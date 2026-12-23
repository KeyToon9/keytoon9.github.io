(() => {
  'use strict';
  const root = document.documentElement;
  const local = location.protocol === 'file:';

  // A web server resolves directory links automatically. A file URL needs the filename.
  function resolveDirectory(link) {
    if (!local || !link) return;
    const url = new URL(link.href, document.baseURI);
    if (url.protocol === 'file:' && url.pathname.endsWith('/')) {
      url.pathname += 'index.html';
      link.href = url.href;
    }
  }
  if (local) {
    document.querySelectorAll('a[href]').forEach(resolveDirectory);
    document.addEventListener('click', event => resolveDirectory(event.target.closest('a[href]')), true);
  }

  const handback=document.querySelector('.return-file');
  if(handback&&window===top){
    const index=Number(handback.dataset.index);
    const article=new URL(root.dataset.root+window.writings[index].path+(local?'index.html':''),location.href);
    document.addEventListener('click',event=>{
      if(event.defaultPrevented||event.button||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
      const link=event.target.closest('a[href]');
      if(!link||link.href!==handback.href||link.target==='_blank')return;
      try{
        const last=JSON.parse(sessionStorage.getItem('kt:slot'));
        const scroll=last?.url===article.href?last.scroll:0;
        sessionStorage.setItem('kt:slot',JSON.stringify({index,url:article.href,scroll,returning:true}));
      }catch{}
    });
  }

  const theme = document.querySelector('[data-theme-toggle]');
  if (theme) {
    const icon = theme.querySelector('path');
    const sun = icon.getAttribute('d');
    const moon = 'M233.54,142.23a8,8,0,0,0-8-2,88.08,88.08,0,0,1-109.8-109.8,8,8,0,0,0-10-10,104.84,104.84,0,0,0-52.91,37A104,104,0,0,0,136,224a103.09,103.09,0,0,0,62.52-20.88,104.84,104.84,0,0,0,37-52.91A8,8,0,0,0,233.54,142.23ZM188.9,190.34A88,88,0,0,1,65.66,67.11a89,89,0,0,1,31.4-26A106,106,0,0,0,96,56,104.11,104.11,0,0,0,200,160a106,106,0,0,0,14.92-1.06A89,89,0,0,1,188.9,190.34Z';
    function applyTheme(light) {
      if (light) root.dataset.theme = 'light';
      else delete root.dataset.theme;
      icon.setAttribute('d', light ? moon : sun);
      theme.title = light ? '切换到深色主题' : '切换到浅色主题';
      theme.setAttribute('aria-label', theme.title);
    }
    applyTheme(root.dataset.theme === 'light');
    theme.addEventListener('click', () => {
      applyTheme(root.dataset.theme !== 'light');
      try { localStorage.setItem('kt:theme', root.dataset.theme || 'dark'); } catch {}
    });
    window.addEventListener('storage', event => {
      if (event.key === 'kt:theme' || event.key === null) applyTheme(event.newValue !== 'dark');
    });
    window.addEventListener('pageshow', event => {
      if (event.persisted) {
        try { applyTheme(localStorage.getItem('kt:theme') !== 'dark'); } catch {}
      }
    });
  }

  const zoom = document.querySelector('#zoom');
  const search = document.querySelector('#search');
  for (const dialog of [search, zoom]) {
    if (!dialog) continue;
    dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
      if (event.target === dialog) dialog.close();
    });
    // A query string in a native search input can consume Escape before dialog cancellation.
    dialog.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault();
        dialog.close();
      }
    });
    window.addEventListener('pagehide', () => dialog.close());
  }

  if (search) {
    const input = search.querySelector('input');
    const matches = search.querySelector('.matches');
    const writings = window.writings || [];
    let selected = -1;
    let links = [];
    matches.id = 'search-results';
    matches.setAttribute('role', 'listbox');
    matches.setAttribute('aria-label', '搜索结果');
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-controls', matches.id);
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-autocomplete', 'list');

    function select(index, reveal = true) {
      links[selected]?.classList.remove('active');
      links[selected]?.setAttribute('aria-selected', 'false');
      selected = index;
      const link = links[index];
      if (link) {
        link.classList.add('active');
        link.setAttribute('aria-selected', 'true');
        input.setAttribute('aria-activedescendant', link.id);
        if (reveal) link.scrollIntoView({block: 'nearest'});
      } else input.removeAttribute('aria-activedescendant');
    }

    function highlight(parent, value, query) {
      const offset = query ? value.toLowerCase().indexOf(query) : -1;
      if (offset < 0) {
        parent.textContent = value;
        return;
      }
      const mark = document.createElement('mark');
      mark.textContent = value.slice(offset, offset + query.length);
      parent.append(value.slice(0, offset), mark, value.slice(offset + query.length));
    }

    function render() {
      const query = input.value.trim().toLowerCase();
      const results = [];
      for (const post of writings) {
        const tags = post.tags.join(' · ');
        const bodyIndex = post.text.toLowerCase().indexOf(query);
        const rank = post.title.toLowerCase().includes(query) ? 0 :
          tags.toLowerCase().includes(query) ? 1 : 2;
        if (rank === 2 && bodyIndex < 0) continue;
        const start = Math.max(0, bodyIndex - 15);
        const end = bodyIndex + query.length + 25;
        const snippet = rank < 2 ? tags : (start ? '…' : '') + post.text.slice(start, end) +
          (end < post.text.length ? '…' : '');
        results.push({post, rank, snippet});
      }
      results.sort((a, b) => a.rank - b.rank);
      matches.replaceChildren();
      selected = -1;
      links = results.map(({post, snippet}, i) => {
        const link = document.createElement('a');
        link.id = 'match-' + i;
        link.className = 'match';
        link.href = root.dataset.root + post.path;
        resolveDirectory(link);
        link.setAttribute('role', 'option');
        link.setAttribute('aria-selected', 'false');
        const title = document.createElement('strong');
        const details = document.createElement('small');
        highlight(title, post.title, query);
        highlight(details, post.path.slice(0, 10).replaceAll('/', '.') + '  ·  ' + snippet, query);
        link.append(title, details);
        link.addEventListener('pointermove', () => select(i, false));
        link.addEventListener('focus', () => select(i));
        matches.append(link);
        return link;
      });
      if (!links.length) {
        const empty = document.createElement('p');
        empty.className = 'empty';
        empty.setAttribute('role', 'status');
        empty.textContent = '没有找到相关文章，试试其他关键词。';
        matches.append(empty);
      }
      matches.scrollTop = 0;
      select(links.length ? 0 : -1, false);
    }

    function openSearch() {
      if (!search.open) {
        input.value = '';
        render();
        search.showModal();
      }
      input.focus();
      input.select();
    }
    document.querySelectorAll('[data-search]').forEach(button => {
      button.setAttribute('aria-haspopup', 'dialog');
      button.setAttribute('aria-controls', search.id);
      button.addEventListener('click', openSearch);
    });
    document.addEventListener('keydown', event => {
      if (event.isComposing || event.altKey || event.defaultPrevented) return;
      const command = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
      const slash = event.key === '/' && !event.ctrlKey && !event.metaKey &&
        !event.target.closest('input,textarea,select,[contenteditable]');
      if ((!command && !slash) || document.querySelector('dialog[open]:not(#search)')) return;
      event.preventDefault();
      openSearch();
    });
    input.addEventListener('input', render);
    input.addEventListener('keydown', event => {
      if (event.isComposing || !links.length) return;
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault();
        const direction = event.key === 'ArrowUp' ? -1 : 1;
        select((selected + direction + links.length) % links.length);
      }
    });
    search.querySelector('form').addEventListener('submit', event => {
      event.preventDefault();
      links[selected]?.click();
    });
  }

  if (zoom) {
    const full = zoom.querySelector('img');
    full.addEventListener('click', () => zoom.close());
    zoom.addEventListener('close', () => { if (!zoom.open) full.removeAttribute('src'); });
    for (const image of document.querySelectorAll('.article-entry img')) {
      image.tabIndex = 0;
      image.setAttribute('role', 'button');
      image.setAttribute('aria-label', '查看原图' + (image.alt ? ' ' + image.alt : ''));
      image.setAttribute('aria-haspopup', 'dialog');
      function enlarge() {
        full.src = image.currentSrc || image.src;
        full.alt = image.alt;
        zoom.showModal();
      }
      image.addEventListener('click', enlarge);
      image.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          enlarge();
        }
      });
    }
  }

  async function copyText(value) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      const buffer = document.createElement('textarea');
      buffer.value = value;
      buffer.style.cssText = 'position:fixed;top:0;opacity:0';
      const previous = document.activeElement;
      document.body.append(buffer);
      buffer.select();
      try { return document.execCommand('copy'); }
      catch { return false; }
      finally { buffer.remove(); previous?.focus({preventScroll:true}); }
    }
  }
  for (const block of document.querySelectorAll('.article-entry figure.highlight')) {
    const pre = block.querySelector('.code pre');
    if (!pre) continue;
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'copy-code';
    copy.textContent = '复制';
    copy.setAttribute('aria-live', 'polite');
    let reset;
    copy.addEventListener('click', async () => {
      const content = pre.cloneNode(true);
      content.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
      const ok = await copyText(content.textContent.replace(/\n$/, ''));
      copy.textContent = ok ? '已复制' : '复制失败';
      clearTimeout(reset);
      reset = setTimeout(() => { copy.textContent = '复制'; }, 1800);
    });
    block.append(copy);
  }
})();
