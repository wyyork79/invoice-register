'use strict';
// Batch processing stays in the browser; recognize one document at a time to limit memory.
const BATCH_LIMIT=50,BATCH_BYTES=150*1024*1024,FILE_BYTES=15*1024*1024;
let batchItems=[],batchKeys=[],batchWorking=false,batchSaving=false,batchPaused=false,batchStop=false,batchEdit=null,batchProgressText='';
const batchCurrencies=[...$('currency').options].map(o=>o.value).filter(Boolean);
const batchLabels={pending:'等待辨認',processing:'辨認中',ready:'待確認',review:'需要核對',duplicate:'重複文件',invalid:'無法加入',saved:'已儲存',error:'儲存失敗'};
const batchKey=d=>d.company&&d.invoice_no?norm(d.company)+'\u0000'+norm(d.invoice_no):'';
function batchDuplicate(item){
 const key=batchKey(item.data);
 const existing=batchKeys.find(k=>(item.hash&&k.hash===item.hash)||(key&&batchKey(k)===key));
 if(existing)return item.hash&&existing.hash===item.hash?'同一原始文件已儲存。':'相同公司及 Invoice No. 已儲存。';
 const other=batchItems.find(x=>x.index<item.index&&!['invalid','duplicate','pending','processing'].includes(x.state)&&((item.hash&&x.hash===item.hash)||(key&&batchKey(x.data)===key)));
 if(other)return item.hash&&other.hash===item.hash?'與本批第 '+(other.index+1)+' 份原始文件相同。':'與本批第 '+(other.index+1)+' 份公司及 Invoice No. 相同。';
 return '';
}
function batchValid(d){
 const a=Number(d.amount);
 return !!String(d.company||'').trim()&&d.amount!==''&&d.amount!=null&&Number.isFinite(a)&&a>=0&&a<=9999999999.99&&batchCurrencies.includes(d.currency)&&!!d.received_at&&!isNaN(Date.parse(d.received_at+'+08:00'));
}
function batchResultNotices(result){
 const f=result.fields,notes=[];
 if(result.documentType==='quotation')notes.push('辨認為 Quotation / 報價單，請確認是否需要記錄。');
 if(!f.company)notes.push('未能辨認公司。');
 if(!f.invoice_no)notes.push('未能辨認 Invoice No.。');
 if(!f.invoice_date)notes.push('未能辨認 Invoice Date。');
 if(f.amount===undefined)notes.push('未能辨認金額。');
 if(!batchCurrencies.includes(f.currency))notes.push('未能辨認貨幣。');
 if(result.rounded)notes.push('金額已四捨五入至兩位小數。');
 return notes;
}
function refreshBatch(){
 const done=batchItems.filter(x=>!['pending','processing'].includes(x.state)).length;
 const ready=batchItems.filter(x=>x.state==='ready'||x.state==='error'),chosen=ready.filter(x=>x.selected);
 const saved=batchItems.filter(x=>x.state==='saved').length;
 const needs=batchItems.filter(x=>x.state==='review').length,dups=batchItems.filter(x=>x.state==='duplicate').length,invalid=batchItems.filter(x=>x.state==='invalid').length;
 $('batchSub').textContent=batchItems.length+' 份 PDF · 每份最多 15 MB';
 $('batchStatus').textContent=(batchWorking?batchProgressText:batchSaving?batchProgressText:batchPaused?'已暫停 · 可繼續辨認':'辨認完成')+' · '+done+'/'+batchItems.length+' 份已處理';
 $('batchProgress').max=batchItems.length||1;$('batchProgress').value=done;
 $('batchSelected').textContent='已選 '+chosen.length+' 份 · 待核對 '+needs+' · 重複 '+dups+' · 不支援 '+invalid+' · 已儲存 '+saved;
 $('batchPause').hidden=(!batchWorking&&!batchPaused)||batchSaving;
 $('batchPause').textContent=batchPaused?'繼續辨認':batchStop?'正在暫停…':'暫停';
 $('batchPause').disabled=batchStop;
 const locked=batchWorking||batchSaving;
 $('batchSelectAll').disabled=locked||!ready.length;$('batchSelectNone').disabled=locked||!chosen.length;
 $('batchSave').disabled=locked||!chosen.length;$('batchSave').textContent=batchSaving?'儲存中…':'確認並儲存 ('+chosen.length+')';
 $('batchClose').disabled=locked;$('batchCancel').disabled=locked;
 const sums={};for(const x of chosen){if(batchValid(x.data))sums[x.data.currency]=(sums[x.data.currency]||0)+Math.round(Number(x.data.amount)*100);}
 $('batchTotal').textContent=Object.keys(sums).length?'已選金額：'+Object.keys(sums).sort().map(c=>money(sums[c],c)).join(' / '):'';
}
function renderBatch(){
 const locked=batchWorking||batchSaving;
 $('batchRows').innerHTML=batchItems.map(x=>{
  const d=x.data,canSelect=['ready','error'].includes(x.state),canEdit=['ready','review','error','duplicate'].includes(x.state)&&!x.exactDuplicate;
  const hasAmount=d.amount!==''&&d.amount!=null&&Number.isFinite(Number(d.amount));
  const badgeClass=x.state==='ready'||x.state==='saved'?'paid':['review','error'].includes(x.state)?(x.state==='error'?'error':''):'neutral';
  const details=[d.invoice_no?'Invoice '+d.invoice_no:'',d.invoice_date||'',d.project||''].filter(Boolean).join(' · ');
  return '<article class="batch-row" data-state="'+x.state+'"><div class="batch-row-head"><input type="checkbox" data-batch-select="'+x.index+'" aria-label="選取 '+esc(x.file.name)+'" '+(x.selected&&canSelect?'checked ':'')+(locked||!canSelect?'disabled':'')+'><div class="batch-file"><strong>'+esc(x.file.name)+'</strong><span class="sub">'+(x.index+1)+' / '+batchItems.length+' · '+Math.max(1,Math.round(x.file.size/1024))+' KB</span></div><span class="badge '+badgeClass+'">'+batchLabels[x.state]+'</span></div><div class="batch-meta"><span class="batch-company">'+esc(d.company||'—')+'</span><span class="batch-amount">'+(hasAmount?esc(d.currency?money(Math.round(Number(d.amount)*100),d.currency):Number(d.amount).toLocaleString('en-HK',{minimumFractionDigits:2,maximumFractionDigits:2})+'（貨幣待定）'):'—')+'</span></div>'+(details?'<div class="batch-note">'+esc(details)+'</div>':'')+(x.note?'<div class="batch-warning">'+esc(x.note)+'</div>':'')+'<div class="batch-row-controls">'+(!['invalid','pending','processing'].includes(x.state)?'<button type="button" class="small" data-batch-view="'+x.index+'" '+(locked?'disabled':'')+'>查看 PDF</button>':'')+(canEdit?'<button type="button" class="small" data-batch-edit="'+x.index+'" '+(locked?'disabled':'')+'>核對 / 修改</button>':'')+'</div></article>';
 }).join('');
 refreshBatch();
}
async function batchHash(file){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');}
async function startBatch(files){
 if(!files.length||$('batchDialog').open||$('editor').open||busy||recognizing||batchWorking||batchSaving)return;
 if(files.length>BATCH_LIMIT){showToast('每批最多 50 份，請分批選擇。');return;}
 if(files.reduce((n,f)=>n+f.size,0)>BATCH_BYTES){showToast('每批合計最多 150 MB，請分批選擇。');return;}
 const received=localInput();
 batchItems=files.map((file,index)=>{
  const invalid=!/\.pdf$/i.test(file.name)||!file.size||file.size>FILE_BYTES;
  return {file,index,state:invalid?'invalid':'pending',note:invalid?'只支援非空白 PDF，每份最多 15 MB。':'',selected:false,hash:'',exactDuplicate:false,data:{company:'',invoice_no:'',amount:'',currency:'',received_at:received,invoice_date:'',project:'',category:'',status:'unpaid',paid_date:'',notes:''}};
 });
 batchKeys=[];batchPaused=false;batchStop=false;batchWorking=true;batchProgressText='正在檢查本機紀錄…';
 $('batchDialog').showModal();renderBatch();
 try{
  batchKeys=await window.InvoiceStorage.duplicateKeys();
 }catch(e){
  batchWorking=false;batchPaused=false;
  for(const item of batchItems)if(item.state==='pending'){item.state='invalid';item.note='未能讀取本機紀錄：'+(e.message||'請稍後再試');}
  renderBatch();return;
 }
 await processBatch();
}
async function processBatch(){
 batchWorking=true;batchPaused=false;batchStop=false;renderBatch();
 for(const x of batchItems){
  if(batchStop)break;
  if(x.state!=='pending')continue;
  x.state='processing';batchProgressText='正在辨認第 '+(x.index+1)+' 份';renderBatch();
  try{
   x.hash=await batchHash(x.file);
   const same=batchKeys.some(k=>k.hash===x.hash)||batchItems.some(i=>i.index<x.index&&i.hash===x.hash);
   if(same){x.state='duplicate';x.exactDuplicate=true;x.note='同一原始 PDF 已存在於紀錄或本批文件。';}
   else{
    const result=await recognizeFile(x.file,(msg)=>{batchProgressText='第 '+(x.index+1)+' 份：'+msg;refreshBatch();});
    Object.assign(x.data,result.fields);
    x.data.currency=batchCurrencies.includes(x.data.currency)?x.data.currency:'';
    const notes=batchResultNotices(result);x.source=result.amountSource||'';x.originalNotices=notes;
    const duplicate=batchDuplicate(x);
    if(duplicate){x.state='duplicate';x.note=duplicate;}
    else if(notes.length||!batchValid(x.data)){x.state='review';x.note=notes.join(' ');}
    else{x.state='ready';x.selected=true;x.note=x.source?'金額來源：'+x.source:'';}
   }
  }catch(e){x.state='review';x.note='未能自動辨認：'+(e.message||'未知錯誤')+'。可手動核對。';}
  renderBatch();
  await new Promise(resolve=>setTimeout(resolve,0));
 }
 batchWorking=false;batchPaused=batchItems.some(x=>x.state==='pending');batchStop=false;renderBatch();
}
function openBatchEdit(i){
 const x=batchItems[i];if(!x||batchWorking||batchSaving||x.exactDuplicate||!['ready','review','error','duplicate'].includes(x.state))return;
 openEditor();batchEdit=x;
 for(const k of fields)$(k).value=x.data[k]??'';
 $('paid_date').disabled=$('status').value!=='paid';
 $('formTitle').textContent='核對批量發票';$('formSub').textContent='第 '+(x.index+1)+' / '+batchItems.length+' 份 · 確認後返回清單';
 selectedFile=x.file;setFileLabel();$('changeFile').hidden=true;$('saveBtn').textContent='確認資料';
 recognition((x.note||'請核對公司、編號、金額及貨幣。')+'\n此步只更新待儲存資料，返回清單後再一併儲存。',x.state!=='ready');
}
function saveBatchEdit(){
 if(!batchEdit)return false;
 const x=batchEdit,data=Object.fromEntries(fields.map(k=>[k,$(k).value]));
 if(!batchValid(data)){formErr('請輸入有效公司、金額、貨幣及收件時間。');return true;}
 x.data=data;const duplicate=batchDuplicate(x);
 if(duplicate){x.state='duplicate';x.selected=false;x.note=duplicate;formErr(duplicate);renderBatch();return true;}
 x.state='ready';x.selected=true;x.note='已手動核對'+(x.source?' · 原金額來源：'+x.source:'');
 closeEditor();renderBatch();return true;
}
function finishBatchEdit(){batchEdit=null;}
function previewBatch(i){
 const x=batchItems[i];if(!x)return;
 const url=URL.createObjectURL(x.file),a=document.createElement('a');a.href=url;a.download=x.file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function updateBatchSelection(i,checked){
 const x=batchItems[i];if(!x||batchWorking||batchSaving||!['ready','error'].includes(x.state))return;
 x.selected=checked;refreshBatch();
}
async function saveBatch(){
 if(batchWorking||batchSaving||batchEdit)return;
 const items=batchItems.filter(x=>x.selected&&['ready','error'].includes(x.state));if(!items.length)return;
 if(!confirm('確認已核對並儲存 '+items.length+' 份發票及原始 PDF？未選取的文件不會儲存。'))return;
 batchSaving=true;let saved=0,processed=0;
 for(const x of items){
  batchProgressText='正在儲存 '+(processed+1)+' / '+items.length+' 份';renderBatch();
  try{
   if(!batchValid(x.data))throw Error('資料不完整');
   const data={...x.data,received_at:new Date(x.data.received_at+'+08:00').toISOString()};
   const form=new FormData();form.append('data',JSON.stringify(data));form.append('file',x.file);
   await api('/api/invoices',{method:'POST',body:form});
   batchKeys.push({company:data.company,invoice_no:data.invoice_no,hash:x.hash});
   x.state='saved';x.selected=false;x.note='已儲存到本機。';saved++;
  }catch(e){
   const message=e.message||'儲存失敗';x.state=/已存在|重複/.test(message)?'duplicate':'error';x.selected=false;x.note=message+'（未儲存）';
  }
  processed++;renderBatch();
 }
 batchSaving=false;await load();renderBatch();
 showToast('已儲存 '+saved+' / '+items.length+' 份'+(saved<items.length?'，請查看未儲存項目。':'。'));
}
function closeBatch(){
 if(batchWorking||batchSaving||batchEdit)return;
 const unsaved=batchItems.filter(x=>!['saved','duplicate','invalid'].includes(x.state)).length;
 if(unsaved&&!confirm('尚有 '+unsaved+' 份未儲存的文件，關閉後將清除本批未儲存資料。繼續？'))return;
 $('batchDialog').close();batchItems=[];batchKeys=[];batchPaused=false;batchProgressText='';$('batchRows').replaceChildren();
}
$('batchUploadBtn').onclick=()=>{$('batchInput').value='';$('batchInput').click();};
$('batchInput').onchange=()=>{const files=[...$('batchInput').files];$('batchInput').value='';startBatch(files);};
$('batchPause').onclick=()=>{if(batchWorking){batchStop=true;refreshBatch();}else if(batchPaused)processBatch();};
$('batchSelectAll').onclick=()=>{for(const x of batchItems)if(['ready','error'].includes(x.state))x.selected=true;renderBatch();};
$('batchSelectNone').onclick=()=>{for(const x of batchItems)x.selected=false;renderBatch();};
$('batchRows').addEventListener('change',e=>{if(e.target.matches('[data-batch-select]'))updateBatchSelection(Number(e.target.dataset.batchSelect),e.target.checked);});
$('batchRows').addEventListener('click',e=>{const b=e.target.closest('[data-batch-edit],[data-batch-view]');if(!b)return;if(b.hasAttribute('data-batch-edit'))openBatchEdit(Number(b.dataset.batchEdit));else previewBatch(Number(b.dataset.batchView));});
$('batchSave').onclick=saveBatch;$('batchClose').onclick=closeBatch;$('batchCancel').onclick=closeBatch;
$('batchDialog').addEventListener('cancel',e=>{e.preventDefault();closeBatch();});
window.addEventListener('beforeunload',e=>{if($('batchDialog').open&&batchItems.some(x=>!['saved','duplicate','invalid'].includes(x.state))){e.preventDefault();e.returnValue='';}});
