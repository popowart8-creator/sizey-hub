export type Product={id:number;name:string;variantGroup?:string;variantLabel?:string;price:number;discount?:number;img:string;gallery:string[];categories:string[];sizes:string[];description:string;seoTitle?:string;seoDescription?:string;seoTags?:string[];tag?:string;published:boolean;version:number;updated:number;sizeKnown:boolean;url:string};
export type Banner={id:string;title:string;description?:string;buttonText?:string;image:string;tone:string;category:string;position:number;published:boolean;version:number;updated:number};
export type Choice={value:string;used:number;banners:number};
export type Choices={revision:number;categories:Choice[];sizes:Choice[]};
export type ChoiceKind='categories'|'sizes';
export type AdminRequest=<T>(path:string,data?:unknown,signal?:AbortSignal)=>Promise<T>;
export type OptionResponse={options:Choices;selected?:string;affectedProducts:number;affectedBanners:number};
