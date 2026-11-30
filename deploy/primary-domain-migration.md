# Primary domain migration

Prepare both exact HTTPS storefront origins before changing DNS. Keep admin and loyalty hosts unchanged. Do not change AUTH_SECRET or data volumes.

Before cutover: inventory legacy URLs from sitemap, analytics and existing catalog; map each product/category/article to a verified destination. Inspect outer Caddy configuration and DNS, back up existing config, and validate a staged configuration serving sizey.ru and www.sizey.ru. Preserve path and query on hub redirects; do not redirect API POST requests until clients have migrated. Verify TLS, catalog, deep links, privacy, auth, cart, orders, loyalty, analytics and push. Existing origin-scoped browser data and push subscriptions require re-enrollment or a separately tested migration. Keep rollback configuration and old release. Only enable permanent redirects after successful verification.
