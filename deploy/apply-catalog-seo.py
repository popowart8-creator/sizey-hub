#!/usr/bin/env python3
"""Apply a reviewed, allowlisted SEO-only patch to the live SIZEY catalog.

Only description, seoTitle, seoDescription and seoTags in hub_products.data change.
All other product fields and publication state remain untouched.
"""
import json
import os
import sqlite3
import sys
import time
from pathlib import Path

ALLOWED = ("description", "seoTitle", "seoDescription", "seoTags")
DB_PATH = Path("/opt/sizey/hub-api/data/hub-content.sqlite")
BACKUP_DIR = Path("/opt/sizey/backups")

def main():
    if len(sys.argv) != 2:
        raise SystemExit("usage: apply-catalog-seo.py deploy/catalog-seo-updates.json")
    updates = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    if not isinstance(updates, list) or len(updates) != 19:
        raise RuntimeError("Expected exactly 19 product patches")
    ids = [p["id"] for p in updates]
    if len(set(ids)) != 19:
        raise RuntimeError("Duplicate product IDs in input")
    for p in updates:
        if set(p) != {"id", "expectedName", *ALLOWED}:
            raise RuntimeError("Unexpected patch keys for product " + str(p.get("id")))
        if not isinstance(p["id"], int) or p["id"] <= 0 or not isinstance(p["expectedName"], str):
            raise RuntimeError("Invalid identity")
        if not isinstance(p["description"], str) or not p["description"].strip() or len(p["description"]) > 8000:
            raise RuntimeError("Invalid description")
        if "Особенности модели" in p["description"]:
            raise RuntimeError("Unexpected features block")
        if not isinstance(p["seoTitle"], str) or len(p["seoTitle"]) > 90:
            raise RuntimeError("Invalid SEO title")
        if not isinstance(p["seoDescription"], str) or len(p["seoDescription"]) > 180:
            raise RuntimeError("Invalid SEO description")
        if not isinstance(p["seoTags"], list) or len(p["seoTags"]) > 8 or any(not isinstance(tag, str) or len(tag) > 50 for tag in p["seoTags"]):
            raise RuntimeError("Invalid SEO tags")
    if not DB_PATH.is_file():
        raise RuntimeError("Catalog database does not exist: no changes made")
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), timeout=15)
    conn.execute("PRAGMA busy_timeout=15000")
    backup = BACKUP_DIR / ("catalog-seo-" + time.strftime("%Y%m%d-%H%M%S") + ".sqlite")
    if backup.exists():
        raise RuntimeError("Backup file already exists")
    backup_conn = sqlite3.connect(str(backup))
    try:
        conn.backup(backup_conn)
    finally:
        backup_conn.close()
    os.chmod(backup, 0o600)
    print("Backup stored at", backup)
    changed = []
    conn.execute("BEGIN IMMEDIATE")
    try:
        # Verify the entire product allowlist before writing anything.
        originals = {}
        for p in updates:
            row = conn.execute("SELECT data FROM hub_products WHERE id=?", (p["id"],)).fetchone()
            if row is None:
                raise RuntimeError("Product missing: " + str(p["id"]))
            data = json.loads(row[0])
            if data.get("id") != p["id"] or data.get("name") != p["expectedName"]:
                raise RuntimeError("Product identity mismatch: " + str(p["id"]))
            originals[p["id"]] = data
        now = int(time.time() * 1000)
        for p in updates:
            current = originals[p["id"]]
            revised = dict(current)
            for key in ALLOWED:
                revised[key] = p[key]
            if revised == current:
                continue
            result = conn.execute(
                "UPDATE hub_products SET data=?, version=version+1, updated=? WHERE id=?",
                (json.dumps(revised, ensure_ascii=False, separators=(",", ":")), now, p["id"]),
            )
            if result.rowcount != 1:
                raise RuntimeError("Update failed: " + str(p["id"]))
            changed.append(p["id"])
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
    verify = sqlite3.connect(str(DB_PATH), timeout=15)
    try:
        for p in updates:
            row = verify.execute("SELECT data FROM hub_products WHERE id=?", (p["id"],)).fetchone()
            data = json.loads(row[0])
            if any(data.get(k) != p[k] for k in ALLOWED):
                raise RuntimeError("Post-update verification failed: " + str(p["id"]))
    finally:
        verify.close()
    print("Catalog SEO verified:", len(updates), "products;", len(changed), "rows changed.")
    print("Product IDs:", ",".join(str(i) for i in ids))

if __name__ == "__main__":
    main()
