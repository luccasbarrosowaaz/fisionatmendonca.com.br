(() => {
  const raiz = document.documentElement;
  const reduz = matchMedia("(prefers-reduced-motion: reduce)").matches;
  raiz.classList.add("js");
  const topo = document.querySelector(".topo");

  // Menu do celular: fecha ao escolher um link ou tocar fora
  document.addEventListener("click", e => {
    const m = document.querySelector(".menu-celular[open]");
    if (m && (e.target.closest(".menu-celular nav a") || !e.target.closest(".menu-celular"))) m.removeAttribute("open");
  });

  // Barra de progresso da leitura
  const barra = document.createElement("div");
  barra.className = "progresso";
  barra.setAttribute("aria-hidden", "true");
  topo?.append(barra);

  // Rolagem suave com inércia
  let lenis = null;
  if (!reduz && window.Lenis) {
    lenis = new Lenis({ duration: 1.15, smoothWheel: true });
    raiz.classList.add("lenis-ativo");
    const loop = t => { lenis.raf(t); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  // Links internos: rolagem suave até a seção, descontando o cabeçalho
  document.addEventListener("click", e => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const alvo = a.getAttribute("href") === "#inicio" ? document.body : document.querySelector(a.getAttribute("href"));
    if (!alvo) return;
    e.preventDefault();
    const destino = alvo === document.body ? 0 : alvo.getBoundingClientRect().top + scrollY - (topo?.offsetHeight || 70) + 1;
    if (lenis) lenis.scrollTo(destino, { duration: 1.3 }); else scrollTo({ top: destino, behavior: reduz ? "auto" : "smooth" });
    history.replaceState(null, "", a.getAttribute("href"));
  });

  // Formulário de agendamento: monta a mensagem e abre o WhatsApp
  const whatsapp = "5511967609999";
  const form = document.getElementById("agendamento");
  if (form) {
    const tel = form.elements.telefone;
    tel.addEventListener("input", () => {
      const d = tel.value.replace(/\D/g, "").slice(0, 11);
      tel.value = d.length > 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length > 6 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : d.length > 2 ? `(${d.slice(0, 2)}) ${d.slice(2)}` : d;
    });
    form.addEventListener("submit", e => {
      e.preventDefault();
      const f = form.elements, erro = form.querySelector(".form-erro");
      form.querySelectorAll(".invalido").forEach(el => el.classList.remove("invalido"));
      const falhas = [];
      if (f.nome.value.trim().length < 3) falhas.push([f.nome, "Informe seu nome."]);
      if (f.telefone.value.replace(/\D/g, "").length < 10) falhas.push([f.telefone, "Informe um WhatsApp com DDD."]);
      if (f.email.value && !f.email.checkValidity()) falhas.push([f.email, "Confira o e-mail."]);
      if (!f.interesse.value) falhas.push([f.interesse, "Escolha o que você procura."]);
      if (falhas.length) {
        falhas.forEach(([el]) => el.classList.add("invalido"));
        erro.textContent = falhas.map(x => x[1]).join(" ");
        falhas[0][0].focus();
        return;
      }
      erro.textContent = "";
      const linhas = [
        "Olá, Nat! Gostaria de agendar uma avaliação.", "",
        "*Meus dados:*",
        `• Nome: ${f.nome.value.trim()}`,
        `• WhatsApp: ${f.telefone.value}`,
        f.email.value ? `• E-mail: ${f.email.value.trim()}` : null,
        `• Procuro: ${f.interesse.value}`,
        f.modalidade ? `• Avaliação: ${f.modalidade.value}` : null,
        `• Melhor período: ${f.periodo.value}`,
        f.mensagem.value.trim() ? `\n*Sobre o meu caso:*\n${f.mensagem.value.trim()}` : null,
        "", "Mensagem enviada pelo site fisionatmendonca.com.br"
      ].filter(l => l !== null);
      window.open(`https://wa.me/${whatsapp}?text=${encodeURIComponent(linhas.join("\n"))}`, "_blank", "noopener");
      // Cópia por e-mail para a Nat. Se falhar, o WhatsApp segue normalmente.
      const dados = Object.fromEntries(["nome", "telefone", "email", "interesse", "modalidade", "periodo", "mensagem", "site"].map(c => [c, f[c]?.value ?? ""]));
      fetch("/api/contato", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dados), keepalive: true }).catch(() => {});
      form.classList.add("enviado");
      form.querySelector(".botao-envio").lastChild.textContent = "Mensagem pronta no WhatsApp";
    });
  }

  // Elementos que surgem ao rolar
  const grupos = [
    [".sobre-texto > *", 70], [".fatos li", 90], [".frase-texto, .frase .kicker", 80],
    [".cabeca > *", 80], [".cartao", 110], [".preco", 110], [".consulta-grade > div > :not(.etapas)", 70], [".etapa", 110],
    [".duvidas-grade > div:first-child > *", 70], [".perguntas details", 70],
    [".contato-info > *", 70], [".formulario", 0]
  ];
  const revelar = [];
  for (const [seletor, passo] of grupos) {
    document.querySelectorAll(seletor).forEach((el, i) => {
      el.classList.add("revelar");
      el.style.setProperty("--atraso", (i % 6) * passo + "ms");
      revelar.push(el);
    });
  }
  document.querySelectorAll(".sobre-foto, .consulta-foto").forEach(el => { el.classList.add("revelar-foto"); revelar.push(el); });
  if ("IntersectionObserver" in window && !reduz) {
    const io = new IntersectionObserver(itens => itens.forEach(item => {
      if (item.isIntersecting) { const el = item.target; el.classList.add("visivel"); io.unobserve(el); if (el.classList.contains("revelar")) setTimeout(() => el.classList.remove("revelar", "visivel"), 1400 + (parseInt(el.style.getPropertyValue("--atraso")) || 0)); }
    }), { rootMargin: "0px 0px -8% 0px", threshold: .12 });
    revelar.forEach(el => io.observe(el));
  } else revelar.forEach(el => el.classList.add("visivel"));

  // Frase que acende palavra por palavra
  const frase = document.querySelector(".frase-texto");
  let palavras = [];
  if (frase && !reduz) {
    frase.innerHTML = frase.textContent.trim().split(/\s+/).map(p => `<span class="palavra">${p.replace(/[<>&]/g, "")}</span>`).join(" ");
    palavras = [...frase.querySelectorAll(".palavra")];
  }

  // Elementos da marca: velocidade e giro conforme a rolagem
  const ritmo = { "deco-lenta": [.12, .025], "deco-media": [.24, -.05], "deco-rapida": [.42, .12] };
  const decos = [...document.querySelectorAll(".deco")].map(el => {
    const tipo = Object.keys(ritmo).find(k => el.classList.contains(k)) || "deco-media";
    return { el, v: ritmo[tipo][0], r: ritmo[tipo][1] };
  });
  if ("IntersectionObserver" in window) {
    const ioDeco = new IntersectionObserver(itens => itens.forEach(i => { if (i.isIntersecting) { i.target.classList.add("no-ar"); ioDeco.unobserve(i.target); } }));
    decos.forEach(d => ioDeco.observe(d.el));
  } else decos.forEach(d => d.el.classList.add("no-ar"));

  // Link do menu da seção atual
  const links = [...document.querySelectorAll('.menu-desktop a[href^="#"]:not(.botao)')];
  const secoes = links.map(a => document.querySelector(a.getAttribute("href"))).filter(Boolean);

  // Parallax e estados a cada quadro
  const heroFoto = document.querySelector(".hero-foto");
  const heroTexto = document.querySelector(".hero-texto");
  const hero = document.querySelector(".hero");
  const folha = document.querySelector(".folha");
  const paralaxe = [...document.querySelectorAll(".consulta-foto img, .frase-grade > img")];
  let pedido = false;
  function atualizar() {
    pedido = false;
    const y = scrollY, alto = innerHeight, total = raiz.scrollHeight - alto;
    barra.style.transform = `scaleX(${total > 0 ? Math.min(y / total, 1) : 0})`;
    topo?.classList.toggle("rolou", y > 24);
    document.querySelector(".whats-flutuante")?.classList.toggle("mostrar", y > alto * .6);
    if (!reduz) {
      if (y < alto * 1.3) {
        const k = Math.min(y / alto, 1);
        if (heroFoto && innerWidth > 900) heroFoto.style.transform = `translate3d(0, ${y * .2}px, 0) scale(${1 + k * .14})`;
        if (heroTexto && innerWidth > 900) { heroTexto.style.transform = `translate3d(0, ${y * -.12}px, 0)`; heroTexto.style.opacity = String(1 - k * 1.1); }
        hero?.style.setProperty("--vinheta", String(k));
      }
      for (const d of decos) {
        const r = d.el.getBoundingClientRect();
        if (r.bottom < -200 || r.top > alto + 200) continue;
        const dist = r.top + r.height / 2 - alto / 2;
        d.el.style.transform = `translate3d(0, ${dist * -d.v}px, 0) rotate(${dist * d.r}deg)`;
      }
      if (palavras.length) {
        const r = frase.getBoundingClientRect();
        const prog = Math.min(Math.max((alto * .85 - r.top) / (r.height + alto * .35), 0), 1);
        const acesas = Math.round(prog * palavras.length * 1.15);
        palavras.forEach((p, i) => p.classList.toggle("acesa", i < acesas));
      }
      if (folha) {
        const r = folha.parentElement.getBoundingClientRect();
        folha.style.transform = `translate3d(0, ${(r.top + r.height / 2 - alto / 2) * -.12}px, 0) rotate(${(r.top - alto / 2) * .02}deg)`;
      }
      for (const img of paralaxe) {
        const r = img.parentElement.getBoundingClientRect();
        if (r.bottom < 0 || r.top > alto) continue;
        img.style.transform = `translate3d(0, ${(r.top + r.height / 2 - alto / 2) * -.05}px, 0)`;
      }
    }
    let atual = null;
    for (const s of secoes) if (s.getBoundingClientRect().top < alto * .4) atual = s;
    links.forEach(a => a.classList.toggle("ativo", atual && a.getAttribute("href") === "#" + atual.id));
  }
  const agendar = () => { if (!pedido) { pedido = true; requestAnimationFrame(atualizar); } };
  addEventListener("scroll", agendar, { passive: true });
  addEventListener("resize", agendar);
  atualizar();
})();
