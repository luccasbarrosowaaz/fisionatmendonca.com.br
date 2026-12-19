import { readFile } from "node:fs/promises";
import sanitize from "sanitize-html";
import { origin, apiKey, layout, instagramUrl } from "../public/config.js";

const template = await readFile(new URL("../templates/home.html", import.meta.url), "utf8");
const escape = value => String(value).replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
const allowedTags = "a article form label input select option textarea button fieldset legend header div img nav span main section p h1 h2 h3 em strong br figure figcaption details summary footer video source ul li".split(" ");
// O ícone do Instagram só aparece quando o perfil está preenchido no editor.
function instagram(page, value) {
  const url = instagramUrl(value);
  return page.replace(/<a\b[^>]*\bclass="insta"[^>]*>/g, () => `<a class="insta" aria-label="Instagram da Natalia Mendonça" ${url ? `href="${url}" target="_blank" rel="noopener"` : 'href="#instagram" hidden'}>`);
}
function render(data) {
  if (!data || data.layout !== layout) return template;
  const body = sanitize(data.body || "", {
    allowedTags, allowedAttributes: {"*":["id","class","aria-label","aria-labelledby","aria-hidden","style","role"],form:["novalidate"],label:["for"],input:["name","type","autocomplete","inputmode","placeholder","required","maxlength","value","checked"],select:["name","required"],option:["value","selected"],textarea:["name","rows","maxlength","placeholder","required"],button:["type"],a:["href"],img:["src","alt","width","height","loading","fetchpriority"],details:["open"],video:["src","controls","preload","poster","playsinline"],source:["src","type"]},
    allowedStyles:{"*":{color:[/^#[a-f0-9]{6}$/i,/^rgb\([0-9, ]+\)$/],"background-color":[/^#[a-f0-9]{6}$/i,/^rgb\([0-9, ]+\)$/],"font-size":[/^\d{1,3}px$/],padding:[/^\d{1,3}px$/]}},
    allowedSchemes:["https","mailto","tel"], allowProtocolRelative:false
  });
  let page = template.replace(/<body>[\s\S]*<\/body>/, () => "<body>"+body+"</body>");
  if (data.title) page=page.replace(/<title>.*?<\/title>/,()=>"<title>"+escape(data.title)+"</title>").replace(/(property="og:title" content=")[^"]*/,(_,start)=>start+escape(data.title));
  if (data.description) page=page.replace(/((?:name="description"|property="og:description") content=")[^"]*/g,(_,start)=>start+escape(data.description));
  if (data.image) page=page.replace(/(property="og:image" content=")[^"]*/,(_,start)=>start+escape(data.image));
  if(data.favicon)page=page.replace(/(rel="icon" href=")[^"]*/,(_,start)=>start+escape(data.favicon));
  page=page.replace(/(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/,(_,open,json,close)=>{
    const schema=JSON.parse(json),[website,person]=schema["@graph"];
    if(data.personName)person.name=data.personName;
    if(data.profession)person.jobTitle=data.profession;
    if(data.personEmail)person.email=data.personEmail;
    if(data.title)website.name=data.title;
    if(data.image)person.image=data.image;
    if(data.description)person.description=data.description;
    if(instagramUrl(data.instagram))person.sameAs=[instagramUrl(data.instagram)];
    return open+JSON.stringify(schema).replace(/</g,"\\u003c")+close;
  });
  return instagram(page, data.instagram);
}
export default async function handler(req,res) {
  res.setHeader("Content-Type","text/html; charset=utf-8");
  res.setHeader("Content-Security-Policy","default-src 'self'; img-src 'self' https:; media-src 'self' https:; style-src 'self' 'unsafe-inline'; font-src 'self'; script-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'");
  res.setHeader("X-Content-Type-Options","nosniff");
  try {
    const response=await fetch(origin+"/rest/v1/rpc/nat_public_page",{method:"POST",headers:{apikey:apiKey,"Content-Type":"application/json"},body:"{}",signal:AbortSignal.timeout(5000)});
    if (!response.ok) throw Error("CMS indisponível");
    res.setHeader("Cache-Control","no-cache");
    return res.status(200).send(render(await response.json()));
  } catch {
    res.setHeader("Retry-After","60");
    return res.status(503).send(template);
  }
}
