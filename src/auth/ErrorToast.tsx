import {createPortal} from 'react-dom';
export default function ErrorToast({message}:{message:string}){return createPortal(<div className="auth-error-toast" role="alert">{message}</div>,document.body)}
