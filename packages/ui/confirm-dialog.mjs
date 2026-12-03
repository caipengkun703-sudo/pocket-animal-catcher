/** A native, focus-trapped modal styled with the calling surface's existing controls. */
export function confirmDialog(message,{title='确认操作',extra='',cancelLabel='取消',acceptLabel='确定',editor=false}={}){
  const dialog=document.createElement('dialog');
  dialog.className=editor?'modal confirmation':'economy-dialog challenge-confirm';
  dialog.setAttribute('aria-label',title);
  const heading=document.createElement('h2');
  heading.textContent=title;
  dialog.append(heading);
  for(const text of [message,extra]){
    if(!text)continue;
    const copy=document.createElement('p');
    copy.textContent=text;
    dialog.append(copy);
  }
  const actions=document.createElement('div');
  actions.className=editor?'modal-actions':'confirm-actions';
  for(const [label,value] of [[cancelLabel,'cancel'],[acceptLabel,'confirm']]){
    const button=document.createElement('button');
    button.type='button';
    button.className=editor?(value==='cancel'?'button':'button danger'):'economy-button';
    button.textContent=label;
    button.autofocus=value==='cancel';
    button.addEventListener('click',()=>dialog.close(value));
    actions.append(button);
  }
  dialog.append(actions);
  document.body.append(dialog);
  return new Promise(resolve=>{
    dialog.addEventListener('close',()=>{
      const accepted=dialog.returnValue==='confirm';
      dialog.remove();
      resolve(accepted);
    },{once:true});
    dialog.showModal();
  });
}

export const confirmEditor=message=>confirmDialog(message,{editor:true});
