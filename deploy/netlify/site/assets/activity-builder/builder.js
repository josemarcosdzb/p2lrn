// Website-only state for a localized authoring / learner-preview / download flow.
export function mountActivityBuilder(root,{copy,validate,build,render,focusPreview=stage=>stage.querySelector('button:not(:disabled),input:not(:disabled)')?.focus()}){
  const find=name=>root.querySelector('[data-builder-'+name+']');
  const fallback=find('fallback');
  const fieldset=find('fields'),form=find('form'),title=find('title'),entries=find('entries');
  const result=find('result'),stage=find('stage'),status=find('status'),errors=find('errors');
  const download=find('download'),restart=find('restart'),restore=find('restore'),jump=find('jump');
  let artifact=null,dispose=null,busy=false;
  const draft=()=>({title:title.value,entries:entries.value});
  const isDirty=()=>artifact&&(artifact.draft.title!==title.value||artifact.draft.entries!==entries.value);
  const say=message=>{if(status.textContent!==message)status.textContent=message;};
  const tracked={title,entries};
  const descriptions=Object.fromEntries(Object.entries(tracked).map(([field,input])=>[
    field,(input.getAttribute('aria-describedby')??'').split(/\s+/u).filter(id=>id&&id!==errors.id)
  ]));
  function sync(){
    const stale=Boolean(isDirty());
    download.disabled=busy||!artifact||stale;
    download.title=stale?copy.stale:'';
    restart.disabled=busy||!artifact;
    restore.hidden=!stale;
    restore.disabled=busy;
    jump.hidden=!artifact;
  }
  function focusIssue(input,line){
    input.focus();
    if(input!==entries||!Number.isInteger(line)||line<1)return;
    const source=input.value;
    const newline=/\r\n|\r|\n/gu;let start=0,match;
    for(let i=1;i<line;i++){
      match=newline.exec(source);if(!match)return;
      start=newline.lastIndex;
    }
    const end=newline.exec(source)?.index??source.length;
    input.setSelectionRange(start,end);
  }
  function showErrors(problems,focus){
    errors.replaceChildren();
    errors.hidden=problems.length===0;
    const lists=new Map();
    for(const problem of problems){
      const issue=typeof problem==='string'?{message:problem,field:'entries'}:problem;
      const field=issue.field==='title'?'title':'entries',input=tracked[field];
      let list=lists.get(field);
      if(!list){
        list=document.createElement('ul');list.id=errors.id+'-'+field;lists.set(field,list);
      }
      const item=document.createElement('li'),link=document.createElement('a');
      link.href='#'+input.id;link.textContent=issue.message;
      link.addEventListener('click',event=>{event.preventDefault();focusIssue(input,issue.line);});
      item.append(link);list.append(item);
    }
    for(const [field,input] of Object.entries(tracked)){
      const list=lists.get(field);
      if(list)input.setAttribute('aria-invalid','true');else input.removeAttribute('aria-invalid');
      const ids=[...descriptions[field],...(list?[list.id]:[])];
      if(ids.length)input.setAttribute('aria-describedby',ids.join(' '));else input.removeAttribute('aria-describedby');
    }
    if(!problems.length)return;
    const heading=document.createElement('p');
    heading.textContent=copy.errorCount(problems.length);
    errors.append(heading,...lists.values());
    if(focus)errors.focus();
  }
  async function display(next){
    const mount=document.createElement('div');
    // Build the replacement first. Caller retains the previous playable board on failure.
    const cleanup=await render(mount,next);
    dispose?.();
    stage.replaceChildren(mount);
    dispose=cleanup;
    result.hidden=false;
  }
  async function generate({focusErrors=false}={}){
    if(busy)return;
    const raw=draft();
    const checked=validate(raw);
    showErrors(checked.problems,focusErrors);
    if(checked.problems.length){sync();return;}
    busy=true;sync();say(copy.generating);
    try{
      const data=await build(checked);
      await display(data);
      artifact={...data,draft:raw};fallback.hidden=true;
      say(isDirty()?copy.stale:copy.ready(checked.words.length));
      if(focusErrors&&!isDirty())window.dispatchEvent(new Event('p2lrn:website-activity-generated'));
    }catch(error){fallback.hidden=false;say(typeof error?.publicMessage==='string'?error.publicMessage:copy.buildError);}
    finally{busy=false;sync();}
  }
  find('generate').addEventListener('click',()=>{void generate({focusErrors:true});});
  title.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();void generate({focusErrors:true});}});
  form.addEventListener('input',()=>{
    if(!errors.hidden)showErrors([],false);
    if(isDirty())say(copy.stale);
    else if(artifact)say(copy.restored);
    sync();
  });
  restore.addEventListener('click',()=>{
    if(!artifact)return;
    title.value=artifact.draft.title;entries.value=artifact.draft.entries;
    showErrors([],false);say(copy.restored);title.focus();sync();
  });
  restart.addEventListener('click',async()=>{
    if(!artifact||busy)return;
    busy=true;sync();
    try{await display(artifact);say(isDirty()?copy.stale:copy.restarted);}
    catch{say(copy.buildError);}
    finally{busy=false;sync();}
  });
  download.addEventListener('click',()=>{
    if(!artifact||isDirty()||busy)return;
    let url=null;
    try{
      // Reuse the exact bytes verified and mounted in the learner preview.
      const blob=new Blob([artifact.bytes],{type:'application/vnd.p2lrn+zip'});
      url=URL.createObjectURL(blob);
      const link=document.createElement('a');
      link.href=url;link.download=artifact.filename;
      root.append(link);link.click();link.remove();
      say(copy.downloading);
      window.dispatchEvent(new Event('p2lrn:website-activity-download'));
    }catch{say(copy.downloadError);}
    finally{if(url)setTimeout(()=>URL.revokeObjectURL(url),30_000);}
  });
  jump.addEventListener('click',event=>{
    if(!artifact)return;
    event.preventDefault();
    focusPreview(stage);
  });
  fieldset.disabled=false;
  sync();
  void generate();
}
