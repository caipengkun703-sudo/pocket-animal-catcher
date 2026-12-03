export function confirmDialog(message:string,options?:{
  title?:string;extra?:string;cancelLabel?:string;acceptLabel?:string;editor?:boolean;
}):Promise<boolean>;
export function confirmEditor(message:string):Promise<boolean>;
