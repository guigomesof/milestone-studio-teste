// Cabeçalho, menu do celular, botão sempre à mão e ano do rodapé.
window.MS = window.MS || {};

(() => {
  const topo = document.querySelector('[data-topo]');
  const botaoMenu = document.querySelector('[data-menu]');
  const menu = document.getElementById('menu');

  const marcarRolagem = () => topo.classList.toggle('rolou', window.scrollY > 8);
  window.addEventListener('scroll', marcarRolagem, { passive: true });
  marcarRolagem();

  // Com o menu aberto por cima da primeira tela, o filme espera.
  const menuAberto = () => botaoMenu.getAttribute('aria-expanded') === 'true';
  function fecharMenu() {
    if (!menuAberto()) return;
    menu.classList.remove('aberto');
    botaoMenu.setAttribute('aria-expanded', 'false');
    if (window.MS.retomarRolo) window.MS.retomarRolo();
  }
  botaoMenu.addEventListener('click', () => {
    if (menuAberto()) return fecharMenu();
    menu.classList.add('aberto');
    botaoMenu.setAttribute('aria-expanded', 'true');
    if (window.MS.pausarRolo) window.MS.pausarRolo();
  });
  menu.addEventListener('click', (e) => { if (e.target.closest('a')) fecharMenu(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menuAberto()) { fecharMenu(); botaoMenu.focus(); }
  });
  document.addEventListener('click', (e) => { if (!topo.contains(e.target)) fecharMenu(); });

  // O botão fixo aparece depois da primeira chamada e some onde já há um botão de conversa à vista.
  // Também some enquanto o filme da primeira tela aparece: nada fica por cima do player.
  const fixo = document.querySelector('[data-fixo]');
  const primeira = document.querySelector('.abertura-acoes .placa-seta');
  if (fixo && primeira && 'IntersectionObserver' in window) {
    const aVista = new Set();
    const obs = new IntersectionObserver((entradas) => {
      entradas.forEach((e) => (e.isIntersecting ? aVista.add(e.target) : aVista.delete(e.target)));
      const mostrar = !aVista.size && primeira.getBoundingClientRect().bottom < 0;
      fixo.classList.toggle('visivel', mostrar);
      fixo.inert = !mostrar;
      // No celular o botão de baixo substitui o do cabeçalho: um de cada vez.
      document.documentElement.classList.toggle('com-fixo', mostrar);
    });
    document.querySelectorAll('main .placa-seta[data-wa], #contato, [data-rolo]').forEach((el) => obs.observe(el));
    fixo.inert = true;
  }

  const ano = document.querySelector('[data-ano]');
  if (ano) ano.textContent = String(new Date().getFullYear());
})();

// Origem da visita (utm_*) e registro de cada clique no WhatsApp.
// Não há rastreador instalado: os eventos ficam em window.dataLayer, prontos para o Google Tag Manager.
(() => {
  const chaves = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
  const guardar = 'ms-origem';
  window.dataLayer = window.dataLayer || [];

  let origem = {};
  try {
    const daUrl = new URLSearchParams(location.search);
    const novos = Object.fromEntries(chaves.filter((k) => daUrl.get(k)).map((k) => [k, daUrl.get(k).slice(0, 80)]));
    if (Object.keys(novos).length) sessionStorage.setItem(guardar, JSON.stringify(novos));
    origem = JSON.parse(sessionStorage.getItem(guardar) || '{}');
  } catch { /* navegação privada sem sessionStorage: segue sem origem */ }

  /** Acrescenta "Origem: ..." à mensagem pronta, só quando a visita trouxe utm_source. */
  function comOrigem(href) {
    if (document.body.dataset.incluirOrigem !== 'sim' || !origem.utm_source || !href.startsWith('https://wa.me/')) return href;
    const url = new URL(href);
    const texto = url.searchParams.get('text') || '';
    if (texto.includes('\n\nOrigem:')) return href;
    const partes = [origem.utm_source, origem.utm_medium, origem.utm_campaign].filter(Boolean).join(' / ');
    url.searchParams.set('text', `${texto}\n\nOrigem: ${partes}`);
    // O padrão escreve o espaço como "+"; em %20 ele chega como espaço em qualquer aparelho.
    return url.toString().replace(/\+/g, '%20');
  }

  window.MS.comOrigem = comOrigem;
  document.querySelectorAll('a[data-wa]').forEach((a) => { a.href = comOrigem(a.getAttribute('href')); });

  const registrar = (e) => {
    const a = e.target.closest && e.target.closest('a[data-wa]');
    if (!a) return;
    window.dataLayer.push({ event: 'whatsapp_click', posicao: a.dataset.wa, servico: a.dataset.waMsg, ...origem });
  };
  document.addEventListener('click', registrar);
  document.addEventListener('auxclick', registrar);
})();

// Carrega a API do player do YouTube só quando ela é necessária, e uma vez.
(() => {
  let promessa = null;
  window.MS.youtube = () => {
    if (promessa) return promessa;
    promessa = new Promise((ok, falha) => {
      if (window.YT && window.YT.Player) return ok(window.YT);
      const prazo = setTimeout(() => { promessa = null; falha(new Error('YouTube não respondeu')); }, 10000);
      window.onYouTubeIframeAPIReady = () => { clearTimeout(prazo); ok(window.YT); };
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.async = true;
      s.onerror = () => { clearTimeout(prazo); promessa = null; falha(new Error('YouTube indisponível')); };
      document.head.appendChild(s);
    });
    return promessa;
  };
})();

// Rolo da primeira tela: um único player mudo, trechos de filmes em sequência.
// Sem movimento automático para quem pede movimento reduzido ou economia de dados.
(() => {
  const tela = document.querySelector('[data-rolo]');
  if (!tela) return;
  const dados = JSON.parse(document.getElementById('rolo-dados').textContent);
  const poster = tela.querySelector('.tela-poster');
  const vaga = tela.querySelector('[data-rolo-player]');
  const tocar = tela.querySelector('[data-rolo-tocar]');
  const tracos = [...document.querySelectorAll('[data-rolo-ir]')];
  const cliente = document.querySelector('[data-rolo-cliente]');
  const detalhe = document.querySelector('[data-rolo-detalhe]');
  const assistir = document.querySelector('[data-rolo-assistir]');
  const pausa = document.querySelector('[data-rolo-pausa]');
  const pausaTexto = document.querySelector('[data-rolo-pausa-texto]');

  const automatico = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    && !(navigator.connection && navigator.connection.saveData);

  const anima = document.documentElement.classList.contains('anima'); // o título também se mexe

  let atual = 0;
  let player = null;
  let pronto = false;
  let querTocar = automatico;
  let visivel = true;
  let bloqueios = 0; // modal aberto ou prévia em andamento
  let relogio = null;
  let vigia = null;

  const podeTocar = () => querTocar && visivel && !bloqueios && !document.hidden;
  // O botão "Pausar" vale para tudo o que se mexe sozinho na primeira tela: o filme e o título.
  const pausado = () => Boolean(window.MS.parado) || (Boolean(player) && !querTocar);
  function parar(valor) {
    window.MS.parado = valor;
    document.dispatchEvent(new CustomEvent('ms:parar'));
  }

  function pintar(progresso = 0) {
    tracos.forEach((b, n) => {
      b.querySelector('i').style.setProperty('--p', n < atual ? 1 : n === atual ? progresso : 0);
      if (n === atual) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
  }

  function legenda() {
    const f = dados[atual];
    cliente.textContent = f.cliente;
    detalhe.textContent = f.detalhe;
    assistir.href = `https://www.youtube.com/watch?v=${f.yt}`;
    assistir.dataset.abrirFilme = f.id;
    poster.removeAttribute('srcset');
    poster.src = f.poster;
    poster.alt = `Cena do filme da ${f.cliente}`;
  }

  function botaoPausa() {
    pausa.hidden = !player && !anima;
    pausa.setAttribute('aria-pressed', String(pausado()));
    pausaTexto.textContent = pausado() ? 'Continuar' : 'Pausar';
  }

  function mostrarPoster() { tela.classList.remove('tocando'); }

  function vigiarInicio() {
    clearTimeout(vigia);
    // Alguns aparelhos (modo de economia do iPhone) bloqueiam o início automático.
    vigia = setTimeout(() => {
      if (player && player.getPlayerState() !== 1 && podeTocar()) { querTocar = false; tocar.hidden = false; botaoPausa(); }
    }, 4500);
  }

  function carregarAtual() {
    const f = dados[atual];
    mostrarPoster();
    player.loadVideoById({ videoId: f.yt, startSeconds: f.de });
    vigiarInicio();
  }

  function ir(n) {
    atual = (n + dados.length) % dados.length;
    legenda();
    pintar(0);
    if (pronto) {
      if (podeTocar()) carregarAtual();
      else { mostrarPoster(); player.cueVideoById({ videoId: dados[atual].yt, startSeconds: dados[atual].de }); }
    }
  }

  function acompanhar() {
    clearInterval(relogio);
    relogio = setInterval(() => {
      const f = dados[atual];
      const t = player.getCurrentTime();
      pintar(Math.min(1, Math.max(0, (t - f.de) / (f.ate - f.de))));
      if (t >= f.ate - 0.25) ir(atual + 1);
    }, 200);
  }

  // Pausa que a página não pediu. Clique no filme: quem clica quer assistir, então abre o filme com som.
  // Qualquer outra (tecla de mídia, fone tirado): o botão passa a dizer "Continuar".
  function pausaDeFora() {
    if (window.MS.abrirFilme && document.activeElement === player.getIframe()) {
      player.getIframe().blur(); // devolve o foco à página antes de o modal guardá-lo
      window.MS.abrirFilme(dados[atual].id);
    } else if (tela.classList.contains('tocando')) {
      querTocar = false;
      botaoPausa();
    }
  }

  function aoMudar(e) {
    if (e.data === 1) { // tocando
      clearTimeout(vigia);
      try { player.unloadModule('captions'); player.unloadModule('cc'); } catch { /* sem legendas */ }
      // Play dado dentro do próprio YouTube depois de um "Pausar": vale como "Continuar".
      if (!querTocar && document.activeElement === player.getIframe()) { querTocar = true; parar(false); }
      if (!podeTocar()) { player.pauseVideo(); return; }
      tocar.hidden = true;
      botaoPausa();
      setTimeout(() => { if (player.getPlayerState() === 1) tela.classList.add('tocando'); }, 250);
      acompanhar();
    } else {
      clearInterval(relogio);
      if (e.data === 0) ir(atual + 1); // fim do vídeo
      else if (e.data === 2 && podeTocar()) pausaDeFora();
    }
  }

  function criar() {
    if (player) return;
    player = {}; // evita criar duas vezes enquanto a API carrega
    window.MS.youtube().then((YT) => {
      const alvo = document.createElement('div');
      vaga.appendChild(alvo);
      const f = dados[atual];
      player = new YT.Player(alvo, {
        host: 'https://www.youtube-nocookie.com',
        videoId: f.yt,
        width: '100%',
        height: '100%',
        playerVars: { autoplay: 0, mute: 1, controls: 0, playsinline: 1, rel: 0, disablekb: 1, fs: 0, iv_load_policy: 3, cc_load_policy: 0, start: f.de, origin: location.origin },
        events: {
          onReady: () => {
            pronto = true;
            player.mute();
            const quadro = player.getIframe();
            quadro.title = 'Trechos de filmes da Milestone, sem som';
            quadro.tabIndex = -1;
            botaoPausa();
            if (podeTocar()) carregarAtual();
          },
          onStateChange: aoMudar,
          onError: () => ir(atual + 1),
        },
      });
    }).catch(() => { player = null; querTocar = false; tocar.hidden = false; });
  }

  function atualizar() {
    if (!pronto) { if (podeTocar() && !player) criar(); return; }
    if (podeTocar()) player.playVideo();
    else if (player.getPlayerState() === 1 || player.getPlayerState() === 3) player.pauseVideo();
  }

  tocar.addEventListener('click', () => {
    querTocar = true;
    parar(false);
    tocar.hidden = true;
    botaoPausa();
    if (!pronto) { criar(); return; }
    carregarAtual();
    // Se o aparelho não deixar, abre o filme no modal, com os controles do YouTube.
    setTimeout(() => { if (player.getPlayerState() !== 1 && querTocar && window.MS.abrirFilme) window.MS.abrirFilme(dados[atual].id); }, 2500);
  });
  pausa.addEventListener('click', () => {
    if (pausado()) {
      parar(false);
      if (automatico || player) querTocar = true;
      if (querTocar) tocar.hidden = true;
    } else {
      querTocar = false;
      parar(true);
    }
    botaoPausa();
    atualizar();
  });
  tracos.forEach((b) => b.addEventListener('click', () => {
    const n = Number(b.dataset.roloIr);
    if (automatico || player) { querTocar = true; parar(false); botaoPausa(); }
    ir(n);
    atualizar();
  }));

  window.MS.pausarRolo = () => { bloqueios += 1; atualizar(); };
  window.MS.retomarRolo = () => { bloqueios = Math.max(0, bloqueios - 1); atualizar(); };

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => { visivel = e.intersectionRatio >= 0.5; atualizar(); }, { threshold: [0, 0.5, 1] }).observe(tela);
  }
  document.addEventListener('visibilitychange', atualizar);

  pintar(0);
  botaoPausa();
  if (!automatico) { tocar.hidden = false; return; }
  // Só depois de a página carregar, para o filme não disputar com a primeira pintura.
  const comecar = () => setTimeout(() => { if (podeTocar()) criar(); }, 600);
  if (document.readyState === 'complete') comecar(); else window.addEventListener('load', comecar, { once: true });
})();

// Filtros, grade assimétrica, prévia ao passar o mouse e modal de cinema.
(() => {
  const grade = document.querySelector('[data-grade]');
  if (!grade) return;
  const itens = [...grade.querySelectorAll('.filme')];
  const botoes = [...document.querySelectorAll('[data-filtro]')];
  const status = document.querySelector('[data-filmes-status]');
  const { filmes, links } = JSON.parse(document.getElementById('filmes-dados').textContent);
  const calmo = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const economia = Boolean(navigator.connection && navigator.connection.saveData);

  /* Filtros. O desenho da grade depende de quantos filmes estão visíveis. */
  function vagas(n) {
    if (n === 1) return ['inteira'];
    if (n === 2) return ['sete', 'cinco'];
    if (n === 4) return ['grande', '', '', 'inteira'];
    if (n === 5) return ['grande', '', '', 'meia', 'meia'];
    if (n === 7) return ['grande', '', '', '', '', '', 'inteira'];
    if (n === 8) return ['grande', '', '', '', '', '', 'meia', 'meia'];
    if (n >= 9) return ['grande', '', '', '', '', '', 'meia', 'meia', 'inteira'];
    return ['grande'];
  }

  const verTodos = document.querySelector('[data-ver-todos]');
  let tudo = false; // em "Todos": só os destaques, ou o acervo inteiro
  let filtroAtual = 'todos';

  function filtrar(filtro, animar, cortina = animar) {
    filtroAtual = filtro;
    const visiveis = itens.filter((el) => {
      const mostra = filtro === 'todos' ? tudo || el.hasAttribute('data-destaque') : el.dataset.cat === filtro;
      el.hidden = !mostra;
      return mostra;
    });
    if (verTodos) {
      verTodos.hidden = filtro !== 'todos';
      verTodos.textContent = tudo ? verTodos.dataset.menos : verTodos.dataset.mais;
      verTodos.setAttribute('aria-expanded', String(tudo));
    }
    const plano = vagas(visiveis.length);
    visiveis.forEach((el, i) => {
      if (plano[i]) el.dataset.vaga = plano[i]; else delete el.dataset.vaga;
      // No celular a grade tem duas colunas: o primeiro, e o último se sobrar, ocupam a linha.
      el.classList.toggle('largo', i === 0 || (i === visiveis.length - 1 && visiveis.length % 2 === 0));
    });
    botoes.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filtro === filtro)));
    const nome = botoes.find((b) => b.dataset.filtro === filtro);
    if (status && animar) status.textContent = `${visiveis.length} filmes: ${nome ? nome.textContent : ''}`;
    if (cortina) revelar(visiveis);
  }

  /* Trocar o que aparece: onde o navegador permite, os quadros deslizam até o lugar novo. */
  function trocar(filtro) {
    encerrarPrevia();
    if (calmo || !document.startViewTransition) { filtrar(filtro, true); return; }
    itens.forEach((el) => { el.style.viewTransitionName = `filme-${el.dataset.filme}`; });
    const passagem = document.startViewTransition(() => filtrar(filtro, true, false));
    passagem.finished.finally(() => itens.forEach((el) => { el.style.viewTransitionName = ''; }));
  }

  /* Entrada dos quadros: uma cortina curta, uma vez. Sem script, tudo já aparece inteiro. */
  function revelar(lista) {
    if (calmo || !grade.animate) return;
    lista.forEach((el, i) => {
      el.querySelector('.filme-quadro').animate(
        [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }],
        { duration: 700, delay: Math.min(i, 6) * 70, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'backwards' },
      );
    });
  }

  botoes.forEach((b) => b.addEventListener('click', () => trocar(b.dataset.filtro)));
  document.querySelectorAll('[data-filtrar]').forEach((a) => a.addEventListener('click', () => filtrar(a.dataset.filtrar, true)));
  if (verTodos) verTodos.addEventListener('click', () => {
    tudo = !tudo;
    if (tudo) { trocar(filtroAtual); return; }
    // Ao recolher, volta ao começo dos filmes para a pessoa não cair no meio de outra seção.
    encerrarPrevia();
    filtrar(filtroAtual, true, false);
    document.getElementById('filmes').scrollIntoView({ block: 'start' });
  });
  filtrar('todos', false);

  if ('IntersectionObserver' in window) {
    const primeiraVez = new IntersectionObserver(([e], obs) => {
      if (!e.isIntersecting) return;
      obs.disconnect();
      revelar(itens.filter((el) => !el.hidden));
    }); // assim que a grade entra: com o quadro já à mostra, a cortina piscaria
    primeiraVez.observe(grade);
  }

  /* Prévia muda ao passar o mouse: um player por vez, só em computador. */
  let previa = null;
  let espera = null;
  function encerrarPrevia() {
    clearTimeout(espera);
    if (!previa) return;
    previa.quadro.classList.remove('previa');
    previa.frame.remove();
    previa = null;
    document.documentElement.classList.remove('com-previa');
    if (window.MS.retomarRolo) window.MS.retomarRolo();
  }
  function embed(yt, extra) {
    const p = new URLSearchParams({ rel: '0', playsinline: '1', origin: location.origin, ...extra });
    return `https://www.youtube-nocookie.com/embed/${yt}?${p}`;
  }
  function quadroYT(src, titulo) {
    const f = document.createElement('iframe');
    f.src = src;
    f.title = titulo;
    f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    f.allowFullscreen = true;
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    return f;
  }

  function iniciarPrevia(quadro, cobreBotao) {
    const f = filmes[quadro.closest('.filme').dataset.filme];
    // Sem loop/playlist: com eles o player mostra botões de anterior e próximo por cima da prévia.
    const frame = quadroYT(embed(f.yt, { autoplay: '1', mute: '1', controls: '0', disablekb: '1', start: String(f.inicio), iv_load_policy: '3', cc_load_policy: '0' }), `Prévia sem som: ${f.titulo}`);
    frame.tabIndex = -1;
    quadro.appendChild(frame);
    quadro.classList.add('previa');
    // No computador o botão fixo pode cair sobre o quadro: ele sai enquanto a prévia roda.
    if (cobreBotao) document.documentElement.classList.add('com-previa');
    previa = { quadro, frame };
    if (window.MS.pausarRolo) window.MS.pausarRolo();
  }

  const lenta = Boolean(navigator.connection && /2g|3g/.test(navigator.connection.effectiveType || ''));
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches && !calmo && !economia) {
    itens.forEach((el) => {
      const quadro = el.querySelector('.filme-quadro');
      quadro.addEventListener('pointerenter', () => {
        encerrarPrevia();
        espera = setTimeout(() => iniciarPrevia(quadro, true), 550);
      });
      quadro.addEventListener('pointerleave', encerrarPrevia);
    });
  } else if (window.matchMedia('(hover: none)').matches && !calmo && !economia && !lenta && 'IntersectionObserver' in window) {
    // No toque não há mouse: o filme que para no meio da tela começa a passar sozinho, mudo.
    const noMeio = new Set();
    let marcado = null;
    const decidir = () => {
      if (previa && noMeio.has(previa.quadro)) return;
      const alvo = [...noMeio].find((q) => !q.closest('.filme').hidden) || null;
      if (alvo === marcado && !previa) return;
      encerrarPrevia();
      marcado = alvo;
      if (alvo) espera = setTimeout(() => iniciarPrevia(alvo, false), 900);
    };
    const meio = new IntersectionObserver((entradas) => {
      entradas.forEach((e) => (e.intersectionRatio >= 0.6 ? noMeio.add(e.target) : noMeio.delete(e.target)));
      decidir();
    }, { rootMargin: '-28% 0px -28% 0px', threshold: [0, 0.6] });
    itens.forEach((el) => meio.observe(el.querySelector('.filme-quadro')));
  }

  /* Modal de cinema. */
  const modal = document.querySelector('[data-cinema]');
  if (!modal || typeof modal.showModal !== 'function') return; // sem <dialog>, o link abre o YouTube
  const tela = modal.querySelector('[data-cinema-tela]');
  const titulo = modal.querySelector('[data-cinema-titulo]');
  const linha = modal.querySelector('[data-cinema-linha]');
  const wa = modal.querySelector('a[data-wa]');

  function abrir(id) {
    const f = filmes[id];
    if (!f) return;
    encerrarPrevia();
    titulo.textContent = f.titulo;
    linha.textContent = `${f.tipo}, ${f.duracao}. ${f.linha}`;
    const cat = links[f.cat] ? f.cat : 'institucional';
    wa.href = window.MS.comOrigem ? window.MS.comOrigem(links[cat]) : links[cat];
    wa.dataset.waMsg = cat;
    tela.replaceChildren(quadroYT(embed(f.yt, { autoplay: '1' }), `${f.titulo}, ${f.tipo}`));
    if (!modal.open) {
      if (window.MS.pausarRolo) window.MS.pausarRolo();
      modal.showModal();
    }
  }
  window.MS.abrirFilme = abrir;

  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-abrir-filme]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    abrir(a.dataset.abrirFilme);
  });
  modal.querySelector('[data-cinema-fechar]').addEventListener('click', () => modal.close());
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.close(); });
  modal.addEventListener('close', () => {
    // O aviso pode chegar depois de outro filme já ter sido aberto: aí o player novo fica.
    if (!modal.open) tela.replaceChildren();
    if (window.MS.retomarRolo) window.MS.retomarRolo();
  });
})();

// Palco dos serviços: abas no computador, painéis que deslizam com o dedo no celular.
(() => {
  const palco = document.querySelector('[data-servicos]');
  if (!palco) return;
  const abas = [...palco.querySelectorAll('[role="tab"]')];
  const paineis = [...palco.querySelectorAll('[role="tabpanel"]')];
  const fila = palco.querySelector('.abas');
  const trilho = palco.querySelector('[data-paineis]');
  const deslizante = window.matchMedia('(max-width: 899px)');
  let atual = 0;
  let emViagem = 0; // rolagem pedida por toque na aba: não deixa a posição intermediária trocar a aba
  let quadro = 0;

  // No celular a fila acompanha a altura do cartão da vez.
  const ajustarAltura = () => { trilho.style.height = deslizante.matches ? `${paineis[atual].offsetHeight}px` : ''; };

  let limpeza = 0;

  function marcar(n) {
    // A foto anterior fica por baixo enquanto a nova entra: sem quadro vazio no meio da troca.
    if (n !== atual) {
      clearTimeout(limpeza);
      paineis.forEach((p, i) => p.classList.toggle('saindo', i === atual));
      limpeza = setTimeout(() => paineis.forEach((p) => p.classList.remove('saindo')), 850);
    }
    atual = n;
    abas.forEach((a, i) => {
      a.setAttribute('aria-selected', String(i === n));
      a.tabIndex = i === n ? 0 : -1;
    });
    paineis.forEach((p, i) => p.classList.toggle('ativo', i === n));
    ajustarAltura();
    if (deslizante.matches) {
      const aba = abas[n];
      fila.scrollTo({ left: aba.offsetLeft - (fila.clientWidth - aba.offsetWidth) / 2, behavior: 'smooth' });
    }
  }

  const inicioDe = (p) => p.offsetLeft - paineis[0].offsetLeft;

  function escolher(n) {
    marcar(n);
    if (!deslizante.matches) return;
    clearTimeout(emViagem);
    emViagem = setTimeout(() => { emViagem = 0; }, 700);
    trilho.scrollTo({ left: inicioDe(paineis[n]), behavior: 'smooth' });
  }

  abas.forEach((a, n) => {
    a.addEventListener('click', () => escolher(n));
    a.addEventListener('keydown', (e) => {
      const passo = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!passo && e.key !== 'Home' && e.key !== 'End') return;
      e.preventDefault();
      const alvo = e.key === 'Home' ? 0 : e.key === 'End' ? abas.length - 1 : (n + passo + abas.length) % abas.length;
      escolher(alvo);
      abas[alvo].focus({ preventScroll: true });
    });
  });

  trilho.addEventListener('scroll', () => {
    if (emViagem || quadro || !deslizante.matches) return;
    quadro = requestAnimationFrame(() => {
      quadro = 0;
      const fim = trilho.scrollLeft >= trilho.scrollWidth - trilho.clientWidth - 2;
      let n = paineis.length - 1;
      if (!fim) n = paineis.reduce((melhor, p, i) => (Math.abs(inicioDe(p) - trilho.scrollLeft) < Math.abs(inicioDe(paineis[melhor]) - trilho.scrollLeft) ? i : melhor), 0);
      if (n !== atual) marcar(n);
    });
  }, { passive: true });

  paineis[0].classList.add('ativo');
  // Fotos e letras que chegam depois mudam a altura dos cartões.
  if ('ResizeObserver' in window) {
    const medida = new ResizeObserver(ajustarAltura);
    paineis.forEach((p) => medida.observe(p));
  } else ajustarAltura();
  deslizante.addEventListener('change', ajustarAltura);
})();

// A conversa pronta do fim: a pessoa escolhe o assunto, a mensagem se escreve e vai para o WhatsApp.
(() => {
  const caixa = document.querySelector('[data-conversa]');
  if (!caixa) return;
  const { mensagens, links } = JSON.parse(document.getElementById('conversa-dados').textContent);
  const fantasma = caixa.querySelector('[data-conversa-fantasma]'); // reserva o tamanho final
  const escrita = caixa.querySelector('[data-conversa-escrita]');
  const aviso = caixa.querySelector('[data-conversa-aviso]');
  const botao = caixa.querySelector('a[data-wa]');
  const anima = document.documentElement.classList.contains('anima');
  let relogio = 0;

  function escrever(texto) {
    clearInterval(relogio);
    fantasma.textContent = texto;
    if (!anima) { escrita.textContent = texto; return; }
    let n = 0;
    escrita.textContent = '';
    relogio = setInterval(() => {
      n += 2;
      escrita.textContent = texto.slice(0, n);
      if (n >= texto.length) clearInterval(relogio);
    }, 18);
  }

  function escolher(assunto, anunciar) {
    if (!mensagens[assunto]) return;
    botao.href = window.MS.comOrigem ? window.MS.comOrigem(links[assunto]) : links[assunto];
    botao.dataset.waMsg = assunto;
    if (anunciar) aviso.textContent = `Mensagem pronta: ${mensagens[assunto]}`;
    escrever(mensagens[assunto]);
  }

  caixa.addEventListener('change', (e) => { if (e.target.name === 'assunto') escolher(e.target.value, true); });

  // Ao voltar para a página, o navegador pode trazer outra escolha marcada.
  window.addEventListener('pageshow', () => {
    const marcado = caixa.querySelector('input[name="assunto"]:checked');
    if (marcado && marcado.value !== botao.dataset.waMsg) escolher(marcado.value, false);
  });

  // Na primeira vez que aparece, a mensagem se escreve sozinha.
  if (anima && 'IntersectionObserver' in window) {
    escrita.textContent = '';
    const olho = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      olho.disconnect();
      escrever(fantasma.textContent);
    }, { threshold: 0.6 });
    olho.observe(escrita.parentElement);
  }
})();

// Movimento guiado pela rolagem e o título que troca de palavra.
// Sem script, ou com "reduzir movimento" no sistema (sem a classe `anima`), a página fica parada e inteira.
(() => {
  const raiz = document.documentElement;
  const anima = raiz.classList.contains('anima');
  const topo = document.querySelector('[data-topo]');
  const entre = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));
  const todos = (s) => [...document.querySelectorAll(s)];

  /* Só o que está perto da tela é recalculado, uma vez por quadro. */
  const alvos = [];
  const porElemento = new WeakMap();
  const olho = 'IntersectionObserver' in window
    ? new IntersectionObserver((entradas) => { entradas.forEach((e) => { porElemento.get(e.target).perto = e.isIntersecting; }); pedir(); }, { rootMargin: '25% 0px' })
    : null;
  function seguir(el, desenhar) {
    const alvo = { el, desenhar, perto: !olho };
    alvos.push(alvo);
    if (olho) { porElemento.set(el, alvo); olho.observe(el); }
  }

  let pedido = 0;
  function pedir() { if (!pedido) pedido = requestAnimationFrame(quadro); }
  function quadro() {
    pedido = 0;
    const altura = window.innerHeight;
    // Primeiro todas as medidas, depois todas as mudanças: o navegador não recalcula no meio.
    const medidas = alvos.filter((a) => a.perto).map((a) => [a, a.el.getBoundingClientRect()]);
    const resto = raiz.scrollHeight - altura;
    topo.style.setProperty('--pagina', resto > 0 ? entre(window.scrollY / resto).toFixed(4) : '0');
    desenharFilme();
    medidas.forEach(([a, r]) => a.desenhar(r, altura));
  }

  /* Primeira tela (computador): o filme começa inteiro e abre até as bordas. */
  const abertura = document.getElementById('inicio');
  const tela = abertura && abertura.querySelector('.tela');
  const largo = window.matchMedia('(min-width: 960px)');
  let filme = null;

  function medirFilme() {
    filme = null;
    if (!tela) return;
    ['--escala', '--escala0', '--alt-tela'].forEach((v) => abertura.style.removeProperty(v));
    if (!anima || !largo.matches) return;
    const cheia = tela.offsetHeight; // medida sem a escala
    const topoDoFilme = () => tela.getBoundingClientRect().top + window.scrollY;
    let inicial = 1;
    // Duas voltas: o título acompanha a largura do filme, e isso pode mudar a altura dele.
    for (let volta = 0; volta < 2; volta += 1) {
      inicial = entre((window.innerHeight - topoDoFilme() - 12) / cheia, 0.56, 0.88);
      abertura.style.setProperty('--escala0', inicial.toFixed(4));
    }
    abertura.style.setProperty('--alt-tela', `${cheia}px`);
    filme = { inicial, curso: Math.max(1, topoDoFilme() - topo.offsetHeight) };
    desenharFilme();
  }

  function desenharFilme() {
    if (!filme) return;
    const p = entre(window.scrollY / filme.curso);
    abertura.style.setProperty('--escala', (filme.inicial + (1 - filme.inicial) * p).toFixed(4));
  }

  if (anima) {
    /* Faixas e bastidores: andam para o lado enquanto a página anda para baixo. */
    todos('[data-correr]').forEach((el) => {
      const sentido = Number(el.dataset.correr);
      const moldura = el.parentElement;
      seguir(moldura, (r, altura) => {
        const p = entre((altura - r.top) / (altura + r.height));
        const curso = Math.max(0, Math.min(el.scrollWidth - moldura.clientWidth, window.innerWidth * 0.55));
        el.style.transform = `translate3d(${((sentido < 0 ? -p : p - 1) * curso).toFixed(1)}px, 0, 0)`;
      });
    });

    /* A pergunta se acende palavra por palavra. */
    todos('[data-acender]').forEach((el) => {
      const palavras = [...el.querySelectorAll('span')];
      seguir(el, (r, altura) => {
        const acesas = Math.round(entre((altura * 0.86 - r.top) / (altura * 0.46)) * palavras.length);
        palavras.forEach((s, i) => s.classList.toggle('acesa', i < acesas));
      });
    });

    /* A estrada do processo se desenha, e cada marco acende quando ela chega nele. */
    todos('[data-estrada]').forEach((el) => {
      const marcos = [...el.children];
      seguir(el, (r, altura) => {
        const deitada = window.innerWidth >= 900;
        const feito = entre((altura * 0.82 - r.top) / (deitada ? altura * 0.42 : r.height));
        el.style.setProperty('--feito', feito.toFixed(3));
        marcos.forEach((li) => {
          const ponto = deitada ? li.offsetLeft / el.offsetWidth : li.offsetTop / el.offsetHeight;
          li.classList.toggle('passou', feito > ponto + 0.01);
        });
      });
    });

    /* A imagem anda um pouco dentro de cada quadro de filme. */
    todos('.filme-quadro').forEach((el) => {
      seguir(el, (r, altura) => {
        if (!r.height) return;
        const p = entre((altura - r.top) / (altura + r.height));
        el.style.setProperty('--desloca', `${((0.5 - p) * 7).toFixed(2)}%`);
      });
    });

    /* A foto do fim se aproxima e assenta. */
    const fim = document.getElementById('contato');
    if (fim) seguir(fim, (r, altura) => fim.style.setProperty('--zoom', (1.16 - 0.16 * entre((altura - r.top) / altura)).toFixed(3)));

    /* Títulos de seção aparecem uma vez. */
    todos('main section:not(.abertura, .encerramento) h2:not(.sr, [data-acender])').forEach((h) => {
      h.classList.add('sobe');
      seguir(h.parentElement, () => { if (h.parentElement.getBoundingClientRect().top < window.innerHeight * 0.9) h.classList.add('visto'); });
    });
  }

  /* O título: "vista", "entendida", "lembrada". Para fora da tela e no botão "Pausar". */
  const troca = document.querySelector('[data-troca]');
  if (anima && troca) {
    const palavras = [...troca.children];
    let atual = 0;
    let relogio = 0;
    let naTela = true;
    const passo = () => {
      const sai = palavras[atual];
      atual = (atual + 1) % palavras.length;
      const entra = palavras[atual];
      // A que volta se reposiciona embaixo sem animar, para sempre entrar de baixo para cima.
      entra.classList.add('sem-transicao');
      entra.classList.remove('saiu');
      void entra.offsetWidth;
      entra.classList.remove('sem-transicao');
      sai.classList.remove('atual');
      sai.classList.add('saiu');
      entra.classList.add('atual');
    };
    const ajustar = () => {
      const roda = naTela && !document.hidden && !window.MS.parado;
      if (roda && !relogio) relogio = setInterval(passo, 2200);
      if (!roda && relogio) { clearInterval(relogio); relogio = 0; }
    };
    if ('IntersectionObserver' in window) new IntersectionObserver(([e]) => { naTela = e.isIntersecting; ajustar(); }).observe(troca);
    document.addEventListener('visibilitychange', ajustar);
    document.addEventListener('ms:parar', ajustar);
    ajustar();
  }

  window.addEventListener('scroll', pedir, { passive: true });
  window.addEventListener('resize', () => { medirFilme(); pedir(); });
  window.addEventListener('load', () => { medirFilme(); pedir(); });
  if (document.fonts) document.fonts.ready.then(() => { medirFilme(); pedir(); });
  medirFilme();
  pedir();
})();
