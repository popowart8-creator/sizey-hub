import type {ComponentPropsWithoutRef,ReactNode} from 'react';
export default function AuthField({label,children,prefixOnly=false,...input}:{label:string;children?:ReactNode;prefixOnly?:boolean}&ComponentPropsWithoutRef<'input'>){
 return <div className={'auth-field'+(children?' auth-field--with-action':'')+(prefixOnly?' auth-field--prefix-only':'')}>
  <input {...input} placeholder={label}/>
  <label htmlFor={input.id}>{label}</label>
  {children}
 </div>;
}
