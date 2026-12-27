(function (wp) {
  const { createElement: h, useState, useEffect, Fragment } = wp.element;
  const { TextControl, SelectControl, Button, PanelBody, Placeholder, Notice, Disabled } = wp.components;
  const { useBlockProps, InspectorControls } = wp.blockEditor;
  const { addQueryArgs } = wp.url;
  const read = query => wp.apiFetch({ path: addQueryArgs('/comparacel/v1/busca', query) });
  const money = value => value == null ? 'sem oferta' : Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  function Edit({ attributes, setAttributes, isSelected }) {
    const { ids, formato, nomes } = attributes;
    const [text, setText] = useState(''), [found, setFound] = useState([]), [names, setNames] = useState({}), [error, setError] = useState('');
    const learn = list => setNames(old => ({ ...old, ...Object.fromEntries(list.map(p => [p.id, p.name])) }));
    useEffect(() => { if (ids.length) read({ ids: ids.join(',') }).then(learn).catch(() => {}); }, []);
    useEffect(() => {
      if (text.trim().length < 2) { setFound([]); return; }
      let live = true;
      const timer = setTimeout(() => read({ q: text }).then(list => { if (live) { learn(list); setFound(list); setError(''); } }).catch(e => live && setError(e.message)), 350);
      return () => { live = false; clearTimeout(timer); };
    }, [text]);
    const move = (index, step) => { const next = [...ids]; [next[index], next[index + step]] = [next[index + step], next[index]]; setAttributes({ ids: next }); };
    const picker = h(Placeholder, { icon: 'cart', label: 'Produtos do Comparacel', instructions: 'Busque pelo nome e clique para incluir. O preço é atualizado sozinho.' },
      h('div', { style: { width: '100%' } },
        h(TextControl, { label: 'Buscar no catálogo', value: text, onChange: setText, __nextHasNoMarginBottom: true, __next40pxDefaultSize: true }),
        error && h(Notice, { status: 'error', isDismissible: false }, error),
        found.filter(p => !ids.includes(p.id)).map(p => h(Button, { key: p.id, variant: 'tertiary', disabled: ids.length >= 12, onClick: () => setAttributes({ ids: [...ids, p.id] }), style: { display: 'block', height: 'auto', textAlign: 'left', whiteSpace: 'normal', padding: '8px' } }, p.name + ' (' + money(p.price) + ')')),
        ids.length > 0 && h('ol', null, ids.map((id, i) => h('li', { key: id }, (names[id] || id) + ' ',
          i > 0 && h(Button, { size: 'small', icon: 'arrow-up-alt2', label: 'Subir', onClick: () => move(i, -1) }),
          i < ids.length - 1 && h(Button, { size: 'small', icon: 'arrow-down-alt2', label: 'Descer', onClick: () => move(i, 1) }),
          h(Button, { size: 'small', icon: 'no-alt', label: 'Remover', onClick: () => setAttributes({ ids: ids.filter(x => x !== id) }) }))))));
    return h('div', useBlockProps(),
      h(InspectorControls, null, h(PanelBody, { title: 'Exibição' }, h(SelectControl, { label: 'Formato', value: formato, onChange: value => setAttributes({ formato: value }), options: [{ label: 'Cartão com botão de oferta', value: 'cartao' }, { label: 'Grade de produtos', value: 'grade' }, { label: 'Tabela comparativa', value: 'tabela' }], __nextHasNoMarginBottom: true, __next40pxDefaultSize: true }),
        formato !== 'cartao' && ids.map(id => h(TextControl, { key: id, label: 'Nome curto', help: names[id] || id, value: nomes[id] || '', onChange: value => setAttributes({ nomes: { ...nomes, [id]: value } }), __nextHasNoMarginBottom: true, __next40pxDefaultSize: true })))),
      (isSelected || !ids.length) && picker,
      ids.length > 0 && h(Disabled, null, h(wp.serverSideRender, { block: 'comparacel/produtos', attributes })));
  }
  wp.blocks.registerBlockType('comparacel/produtos', { edit: Edit, save: () => null });
})(window.wp);
