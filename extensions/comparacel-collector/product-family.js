// Generated from lib/product-family.ts by scripts/build-extension-family.mjs.
(()=>{
function productFamily(input) {
    const normalize = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const brand = normalize(input.brand_name || input.brandName || input.brand || '').replace(/^grupo /, '');
    const raw = input.product_name || input.name || '', title = normalize(raw);
    if (!brand || ['generico', 'sem marca', 'generic'].includes(brand))
        return null;
    const category = normalize(input.categorySlug || input.category || '');
    const type = /\b(portatil)\b/.test(title) ? 'portatil' : /\b(cassete)\b/.test(title) ? 'cassete' : /\b(janela)\b/.test(title) ? 'janela' : /\b(split|hi wall|high wall|hw)\b/.test(title) ? 'split' : '';
    const accessory = /\b(capa|pelicula|suporte|refil|controle remoto|peca|carregador)\b/.test(title) && /^(capa|pelicula|suporte|refil|controle remoto|peca|carregador)\b/.test(title);
    const primary = raw.split(/\s[-–]\s/)[0];
    const air = /ar condicionado|ar condicionado/.test(category) || /\bar condicionado\b/.test(title);
    const modelFree = air ? primary.replace(/\b[a-z0-9]+(?:[-/][a-z0-9]+)*\b/gi, word => /[a-z]/i.test(word) && /\d/.test(word) ? ' ' : word) : primary;
    const text = normalize(modelFree.replace(/\b\d+(?:[.,]\d+)?\s*(?:btus?|gb|tb|mb|mah|ghz|mhz|hz|volts?|v|watts?|w|litros?|l|kg|polegadas|pol|inch|cm|mm)\b/gi, ' '));
    const stop = new Set(('a o os as e de da do das dos em com sem para por novo nova produto modelo marca fabricante original promocao oferta split hi high wall hw ar condicionado condicionador inverter inv smart ai ia wifi wi fi frio fr qf quente so ciclo monofasico trifasico btus btu r32 r 32 branco branca preto preta azul rosa prata vermelho vermelha cinza grafite verde dourado micro ondas microondas memoria ram placa mae processador gabinete fonte nobreak monitor water cooler headset energia protecao componentes computador litros litro gb tb v volts voltagem capacidade refrigeracao celular smartphone telefone tv televisor televisao notebook laptop geladeira refrigerador frost free duplex triplex lavadora maquina lavar roupas liquidificador cafeteira mouse teclado gamer sem fio bluetooth usb hdmi hdr hd full led oled qled camera fone ouvido ventilador portatil cassete janela controle remoto').split(' '));
    for (const word of brand.split(' '))
        stop.add(word);
    const words = [...new Set(text.split(' ').filter(w => (w.length >= 2 || (!air && /^\d+$/.test(w))) && !stop.has(w) && (!/^\d+$/.test(w) || !air)))];
    const alpha = words.filter(w => /^[a-z]+$/.test(w));
    const codes = words.filter(w => /[a-z]/.test(w) && /\d/.test(w));
    // Named lines take precedence over per-variant manufacturer codes.
    const suffix = raw.split(/\s[-–]\s/).slice(1).join(' ');
    const suffixCodes = (suffix.match(/\b[a-z0-9]+(?:[-/][a-z0-9]+)*\b/gi) || []).filter(w => /[a-z]/i.test(w) && /\d/.test(w)).map(normalize);
    // When the main title has no model evidence, its trailing code is essential.
    // Do not discard NH-U12A versus NH-D9L merely because both say Air Cooler.
    const line = air && alpha.length ? alpha : [...words, ...(!air && !words.some(w => /\d/.test(w)) ? suffixCodes : [])];
    if (!line.length)
        return null;
    // Generation and named editions remain distinct within a line.
    const generation = title.match(/\b(?:iphone|ipad)\s*(\d+)\b/)?.[1] || title.match(/\bgalaxy\s*([asz]\d+)\b/)?.[1] || title.match(/\bwatch\s*(?:series\s*)?(\d+)\b/)?.[1] || '';
    const family = [...line].sort().join(' ') + (generation ? ' ' + generation : '');
    return { key: [brand, type, accessory ? 'accessory' : 'product', family].join('|'), brand, line: family, type, category, query: [type || category, brand, ...line, ...(generation && !line.includes(generation) ? [generation] : [])].filter(Boolean).join(' ') };
}
function manufacturerModelKeys(input) {
    const norm = (value) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const brand = norm(input.brand_name || input.brandName || input.brand || '').replace(/ /g, '');
    return [...new Set((input.specs || []).filter(s => /^(?:model|(?:(?:nome|numero|codigo|referencia)(?: do| de)? )?modelo(?: alfanumerico| do fabricante)?)$/.test(norm(s.name || ''))).map(s => norm(String(s.value ?? s.display ?? s.value_text ?? ''))).filter(v => v.split(' ').length <= 2).map(v => v.replace(/ /g, '')).filter(v => v !== brand && v.length >= 4 && v.length <= 45 && /[a-z]/.test(v) && /\d/.test(v) && !/^(?:ddr|usb|hdmi|wifi|hdr|nr|ipx?|sync|btu)\d/.test(v)))];
}
function sameProductFamily(left, right) {
    const a = productFamily(left), b = productFamily(right);
    if (!a || !b || a.brand !== b.brand || (a.category && b.category && a.category !== b.category) || (a.type && b.type && a.type !== b.type) || a.key.split('|')[2] !== b.key.split('|')[2])
        return false;
    const generation = (input) => (input.product_name || input.name || '').toLowerCase().match(/\b(?:iphone|ipad|watch(?: series)?)\s*(\d+)\b|\bgalaxy\s*([asz]\d+)\b/)?.slice(1).find(Boolean);
    const ga = generation(left), gb = generation(right);
    if (ga && gb && ga !== gb)
        return false;
    if (a.line === b.line)
        return true;
    const codes = (input) => [...((input.product_name || input.name || '').match(/\b[a-z0-9]+(?:[-/][a-z0-9]+)*\b/gi) || []).map(w => w.toLowerCase().replace(/[^a-z0-9]/g, ''))];
    const knownLeft = manufacturerModelKeys(left), knownRight = manufacturerModelKeys(right);
    const consistent = (input, code) => {
        const own = codes(input);
        if (own.includes(code))
            return true;
        const prefix = (value) => (value.match(/^[a-z]+/)?.[0] || '').slice(0, 2);
        return !own.some(other => other !== code && other.length >= 4 && /[a-z]/.test(other) && /\d/.test(other) && prefix(other) === prefix(code));
    };
    return knownLeft.some(code => consistent(left, code) && codes(right).includes(code)) || knownRight.some(code => consistent(right, code) && codes(left).includes(code));
}
function offerVariantName(name, specs = []) {
    const norm = (value) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const details = [];
    for (const spec of specs) {
        if (!/^(cor|voltagem|tens[aã]o|capacidade|capacidade de refrigera[cç][aã]o|energia de resfriamento|ciclo|armazenamento|mem[oó]ria ram)$/i.test(spec.name || ''))
            continue;
        const value = String(spec.display ?? spec.value ?? spec.value_text ?? spec.value_number ?? '').trim();
        if (!value || value.length > 45 || /[{}<>]/.test(value) || norm(name).includes(norm(value)))
            continue;
        details.push(`${spec.name}: ${value}${spec.unit && !value.includes(spec.unit) ? ' ' + spec.unit : ''}`);
    }
    return (name + (details.length ? ' · ' + details.slice(0, 4).join(' · ') : '')).slice(0, 300);
}
function familyDisplayName(input) {
    const raw = input.product_name || input.name || '';
    return raw.split(/\s[-–]\s/)[0]
        .replace(/\b\d+(?:[.,]\d+)?\s*(?:btus?|gb|tb|mb|mah|volts?|v|litros?|l|kg)\b/gi, ' ')
        .replace(/\b(?:branc[oa]|pret[oa]|azul|rosa|prata|vermelh[oa]|cinza|grafite|verde|dourad[oa]|somente frio|so frio|só frio|quente e frio|quente\/frio|frio|quente)\b/gi, ' ')
        .replace(/\s*[,;+]\s*(?=[,;+]|$)/g, ' ').replace(/\s+/g, ' ').replace(/[,;+\s]+$/, '').trim();
}

globalThis.comparacelProductFamily={productFamily,sameProductFamily};
})();
