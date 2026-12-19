import {origin, apiKey, layout, instagramUrl} from "../config.js";
const $ = id => document.getElementById(id);
const frame = document.querySelector("iframe");
const note = message => $("status").textContent = message;
let session, revision, selected, template, dirty=false;
const history=[];
async function api(path,body,token,method="POST") {
  const response=await fetch(origin+path,{method,headers:{apikey:apiKey,"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},body:JSON.stringify(body)});
  const data=await response.json();
  if(!response.ok) throw Error(data.message || data.msg || data.error_description || "Falha na solicitação.");
  return data;
}
async function token() {
  if(!session) throw Error("Entre novamente.");
  if(session.expires_at*1000<Date.now()+60000){
    session=await api("/auth/v1/token?grant_type=refresh_token",{refresh_token:session.refresh_token});
    sessionStorage.setItem("nat-session",JSON.stringify(session));
  }
  return session.access_token;
}
const rpc=async(name,body={})=>api("/rest/v1/rpc/"+name,body,await token());
function bind(id,fn){$(id).onclick=async()=>{try{await fn()}catch(e){note(e.message)}}}
const auth=$("auth");
auth.onsubmit=async e=>{
  e.preventDefault();
  try{session=await api("/auth/v1/token?grant_type=password",Object.fromEntries(new FormData(auth)));await openEditor()}catch(err){note(err.message)}
};
bind("first",async()=>{
  if(!auth.reportValidity())return;
  const data=Object.fromEntries(new FormData(auth));
  if(!["luccas@waaz.com.br","felipe.barbosa@waaz.com.br","fisionatmendonca@gmail.com"].includes(data.email.trim().toLowerCase()))throw Error("Use o e-mail autorizado para este site.");
  const created=await api("/auth/v1/signup",data);
  if(created.access_token){session=created;await openEditor()}else note("Verifique seu e-mail para confirmar o cadastro. Depois, volte a este painel para entrar.");
});
async function openEditor(){
  const saved=await rpc("nat_edit_page");
  sessionStorage.setItem("nat-session",JSON.stringify(session));
  revision=saved.revision;
  const response=await fetch("/",{cache:"no-store"});
  if(!response.ok)throw Error("Não foi possível carregar a página.");
  template=new DOMParser().parseFromString(await response.text(),"text/html");
  const stored=saved.draft || saved.live;
  const data=stored?.layout===layout ? stored : {};
  $("seoTitle").value=data.title ?? template.title;
  $("seoDescription").value=data.description ?? template.querySelector('[name="description"]').content;
  $("seoImage").value=data.image ?? template.querySelector('[property="og:image"]').content;
  const person=JSON.parse(template.querySelector('script[type="application/ld+json"]').textContent)["@graph"].find(item=>item["@type"]==="Person");
  $("personName").value=data.personName??person.name;$("profession").value=data.profession??person.jobTitle;
  $("personEmail").value=data.personEmail??person.email;$("favicon").value=data.favicon??template.querySelector('[rel="icon"]').getAttribute("href");
  $("instagram").value=data.instagram??"";
  $("login").hidden=true;$("editor").hidden=false;
  frame.onload=wire;
  frame.srcdoc='<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src '+ "'none'; img-src 'self' https:; media-src 'self' https:; font-src 'self'; style-src 'self' 'unsafe-inline'; form-action 'none'; base-uri 'none'"+'"><link rel="stylesheet" href="/estilo.css"><style>[data-selected]{outline:2px dashed #287c8f;outline-offset:3px}body :is(p,h1,h2,a,img,video,summary):hover{cursor:pointer}</style><body>'+(data.body ?? template.body.innerHTML)+'</body>';
  note("Clique na página para editar.");
}
function previewInstagram(){
  const url=instagramUrl($("instagram").value);
  frame.contentDocument?.querySelectorAll(".insta").forEach(a=>{a.hidden=!url;a.setAttribute("href",url||"#instagram")});
}
function wire(){
  const doc=frame.contentDocument;
  previewInstagram();
  doc.addEventListener("click",e=>{
    e.preventDefault();
    const el=e.target.closest("img,video,a,h1,h2,h3,p,figcaption,summary,span,li,em,strong,header,footer,section");
    if(el) select(el);
  });
}
function html(){
  const body=frame.contentDocument.body.cloneNode(true);
  body.querySelectorAll("[data-selected]").forEach(e=>e.removeAttribute("data-selected"));
  return body.innerHTML;
}
function remember(){history.push(html());if(history.length>35)history.shift();dirty=true}
function field(label,value,update,type="text"){
  const wrap=document.createElement("label"),input=document.createElement(type==="area"?"textarea":"input");
  wrap.append(label,input);input.value=value;
  input.onfocus=remember;input.oninput=()=>{dirty=true;update(input.value)};
  $("fields").append(wrap);
}
function checkUrl(value,media=false){
  try{const u=new URL(value,location.origin);return (media?["https:"]:["https:","mailto:","tel:"]).includes(u.protocol) || (u.origin===location.origin)}catch{return false}
}
function select(el){
  selected?.removeAttribute("data-selected");selected=el;el.setAttribute("data-selected","");
  $("fields").replaceChildren();$("hint").textContent="Selecionado: "+el.tagName.toLowerCase();
  if(el.matches("img,video")){
    field("URL do arquivo",el.getAttribute("src")||"",v=>{if(checkUrl(v,true))el.setAttribute("src",v)});
    field(el.matches("img")?"Texto alternativo":"Descrição do vídeo",el.alt||el.getAttribute("aria-label")||"",v=>el.setAttribute(el.matches("img")?"alt":"aria-label",v));
    const input=document.createElement("input");input.type="file";input.accept=el.matches("img")?"image/png,image/jpeg,image/webp":"video/mp4,video/webm";
    const wrap=document.createElement("label");wrap.append("Enviar arquivo (até 50 MB)",input);$("fields").append(wrap);
    input.onchange=async()=>{try{
      const file=input.files[0];if(!file)return;
      if(file.size>52428800)throw Error("O arquivo excede 50 MB.");
      const path="/storage/v1/object/nat-media/"+crypto.randomUUID()+"."+file.type.split("/")[1];
      const r=await fetch(origin+path,{method:"POST",headers:{apikey:apiKey,Authorization:"Bearer "+await token(),"Content-Type":file.type},body:file});
      if(!r.ok)throw Error("Falha ao enviar arquivo.");remember();el.src=origin+path.replace("/object/","/object/public/");select(el);note("Arquivo inserido.");
    }catch(e){note(e.message)}};
  }else{
    for(const node of el.childNodes){
      if(node.nodeType===3 && node.textContent.trim())field("Texto",node.textContent,v=>node.textContent=v,"area");
    }
  }
  if(el.parentElement && !el.parentElement.matches("body,html")){
    const b=document.createElement("button");b.textContent="Selecionar bloco acima";b.onclick=()=>select(el.parentElement);$("fields").append(b);
  }
  for(const [label,prop] of [["Cor do texto","color"],["Cor de fundo","backgroundColor"]]){
    const labelEl=document.createElement("label"),input=document.createElement("input");input.type="color";
    const color=frame.contentWindow.getComputedStyle(el)[prop].match(/\d+/g);
    if(color)input.value="#"+color.slice(0,3).map(n=>Number(n).toString(16).padStart(2,"0")).join("");
    labelEl.append(label,input);input.onfocus=remember;input.oninput=()=>{dirty=true;el.style[prop]=input.value};$("fields").append(labelEl);
  }
  for(const [label,prop] of [["Tamanho da letra (px)","fontSize"],["Espaço interno (px)","padding"]]){
    field(label,el.style[prop].replace("px",""),v=>{if(/^\d{1,3}$/.test(v))el.style[prop]=v+"px";else if(!v)el.style[prop]=""});
  }
  const link=el.closest("a");if(link)field("Destino do link",link.getAttribute("href")||"",v=>{if(checkUrl(v))link.setAttribute("href",v)});
  if(el.matches("summary")){const b=document.createElement("button");b.textContent="Abrir ou fechar resposta";b.onclick=()=>el.parentElement.open=!el.parentElement.open;$("fields").append(b)}
}
bind("insert",()=>{
  const doc=frame.contentDocument,tag=$("kind").value,el=doc.createElement(tag);
  const block=selected?.closest("section,header,footer") || doc.querySelector("main");
  remember();
  if(tag==="section"){el.className="wrap";el.innerHTML="<h2>Nova seção</h2><p>Escreva aqui.</p>";(selected?.closest("main section")||doc.querySelector("main").lastElementChild).after(el)}
  else{
    if(tag==="img"){el.src="/img/nat.webp";el.width=320;el.alt="Imagem"}
    else if(tag==="video"){el.controls=true;el.preload="metadata";el.width=320;el.setAttribute("aria-label","Vídeo")}
    else{el.textContent=tag==="a"?"Novo botão":"Novo texto";if(tag==="a"){el.href="#contato";el.className="button"}}
    if(selected && !selected.matches("section,header,footer"))(selected.closest("a")||selected).after(el);else block.append(el);
  }
  select(el);
});
bind("remove",()=>{if(selected && confirm("Remover o elemento selecionado?")){remember();selected.remove();selected=null;$("fields").replaceChildren()}});
for(const [id,dir] of [["up",-1],["down",1]])bind(id,()=>{
  const section=selected?.closest("main section");if(!section)return;
  const neighbor=dir<0?section.previousElementSibling:section.nextElementSibling;
  if(neighbor){remember();dir<0?neighbor.before(section):neighbor.after(section)}
});
bind("undo",()=>{if(history.length){frame.contentDocument.body.innerHTML=history.pop();selected=null;$("fields").replaceChildren();dirty=true;previewInstagram()}});
bind("mobile",()=>{$("mobile").textContent=frame.classList.toggle("phone")?"Desktop":"Celular"});
for(const id of ["seoTitle","seoDescription","seoImage","personName","profession","personEmail","favicon"])$(id).oninput=()=>dirty=true;
$("instagram").oninput=()=>{dirty=true;previewInstagram()};
async function save(publish){
  if($("instagram").value.trim() && !instagramUrl($("instagram").value))throw Error("Instagram inválido. Use @usuario ou o link do perfil.");
  if(publish && !confirm("Publicar a versão exibida no site?"))return;
  const payload={layout,body:html(),title:$("seoTitle").value,description:$("seoDescription").value,image:$("seoImage").value};
  for(const id of ["personName","profession","personEmail","favicon","instagram"])payload[id]=$(id).value;
  revision=await rpc("nat_save_page",{payload,previous:revision,publish});dirty=false;note(publish?"Site publicado.":"Rascunho salvo.");
}
bind("save",()=>save(false));bind("publish",()=>save(true));
bind("logout",()=>{if(dirty && !confirm("Sair sem salvar?"))return;dirty=false;sessionStorage.removeItem("nat-session");location.reload()});
window.addEventListener("beforeunload",e=>{if(dirty){e.preventDefault();e.returnValue=""}});
if(sessionStorage.getItem("nat-session")){session=JSON.parse(sessionStorage.getItem("nat-session"));openEditor().catch(e=>note(e.message))}
