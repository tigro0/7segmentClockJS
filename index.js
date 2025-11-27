document.addEventListener('DOMContentLoaded', () => {
    const container = document.getElementById('digital-clock');

    const DIGITS = {
        '0': ['a','b','c','d','e','f'],
        '1': ['b','c'],
        '2': ['a','b','g','e','d'],
        '3': ['a','b','c','d','g'],
        '4': ['f','g','b','c'],
        '5': ['a','f','g','c','d'],
        '6': ['a','f','e','d','c','g'],
        '7': ['a','b','c'],
        '8': ['a','b','c','d','e','f','g'],
        '9': ['a','b','c','d','f','g']
    };

    // Default configuration (customize these)
    const DEFAULT_CONFIG = {
        digitWidth: 90,
        digitHeight: 180,
        segThickness: 20,
        litColor: '#ff6a33',
        litInner: '#ffd8b8',
        offColor: '#1b1b1b',
        simpleBg: '#070707',
        simpleFg: '#ff6a33',
        // background / theme
        bgTop: '#060606',
        bgBottom: '#0d0d0d',
        panelFade: 'rgba(255,255,255,0.02)',
        offTop: '#151515',
        offBottom: '#0f0f0f',
        colonOff: '#2b2b2b',
        // glow alpha multipliers (can be tweaked)
        glowStrongAlpha: 0.9,
        glowWeakAlpha: 0.35,
        // rendering mode: true = complex (glows/shadows), false = simple (flat)
        renderComplex: true,
        updateInterval: 250,
        showSeconds: true,
        blinkColon: true,
        timeFormat: 24 // 24 or 12
    };

    // Load saved config or use defaults
    let CONFIG = Object.assign({}, DEFAULT_CONFIG);
    try{
        const saved = localStorage.getItem('clockConfig');
        if(saved) CONFIG = Object.assign(CONFIG, JSON.parse(saved));
    }catch(e){/* ignore */}
    // track whether simpleFg was customized by the user (so primary color changes don't override it)
    let _simpleFgCustomized = false;
    if(CONFIG.simpleFg && CONFIG.simpleFg !== DEFAULT_CONFIG.simpleFg) _simpleFgCustomized = true;

    // Internal state
    let digits = [];
    let colons = [];
    let ticker = null;

    function applyCssVars(cfg){
        const root = document.documentElement.style;
        root.setProperty('--digit-width', cfg.digitWidth + 'px');
        root.setProperty('--digit-height', cfg.digitHeight + 'px');
        root.setProperty('--seg-thickness', cfg.segThickness + 'px');
        root.setProperty('--lit-color', cfg.litColor);
        root.setProperty('--lit-inner', cfg.litInner);
        root.setProperty('--off-color', cfg.offColor);
        // background + theme
        root.setProperty('--bg-top', (cfg.bgTop !== undefined) ? cfg.bgTop : DEFAULT_CONFIG.bgTop);
        root.setProperty('--bg-bottom', (cfg.bgBottom !== undefined) ? cfg.bgBottom : DEFAULT_CONFIG.bgBottom);
        root.setProperty('--panel-fade', (cfg.panelFade !== undefined) ? cfg.panelFade : DEFAULT_CONFIG.panelFade);
        root.setProperty('--off-top', (cfg.offTop !== undefined) ? cfg.offTop : DEFAULT_CONFIG.offTop);
        root.setProperty('--off-bottom', (cfg.offBottom !== undefined) ? cfg.offBottom : DEFAULT_CONFIG.offBottom);
        root.setProperty('--colon-off', (cfg.colonOff !== undefined) ? cfg.colonOff : DEFAULT_CONFIG.colonOff);
        // compute glow rgba values from litColor (accept hex or rgb/rgba)
        const rgba = parseColorToRgba(cfg.litColor || DEFAULT_CONFIG.litColor);
        const strong = `rgba(${rgba.r},${rgba.g},${rgba.b},${(cfg.glowStrongAlpha !== undefined) ? cfg.glowStrongAlpha : DEFAULT_CONFIG.glowStrongAlpha})`;
        const weak = `rgba(${rgba.r},${rgba.g},${rgba.b},${(cfg.glowWeakAlpha !== undefined) ? cfg.glowWeakAlpha : DEFAULT_CONFIG.glowWeakAlpha})`;
        root.setProperty('--glow-strong', strong);
        root.setProperty('--glow-weak', weak);
    }

    // helper: parse hex (#rgb/#rrggbb) or rgb()/rgba() into {r,g,b,a}
    function parseColorToRgba(input){
        if(!input) return {r:255,g:110,b:60,a:1};
        const s = String(input).trim();
        if(s.startsWith('#')){
            let h = s.replace('#','');
            if(h.length === 3) h = h.split('').map(ch => ch+ch).join('');
            if(h.length >= 6){
                const r = parseInt(h.substring(0,2),16);
                const g = parseInt(h.substring(2,4),16);
                const b = parseInt(h.substring(4,6),16);
                return {r,g,b,a:1};
            }
        }
        // rgb or rgba
        if(s.startsWith('rgb')){
            const nums = s.replace(/rgba?\(|\)|\s/g,'').split(',').map(n => n.trim());
            const r = parseInt(nums[0]) || 0;
            const g = parseInt(nums[1]) || 0;
            const b = parseInt(nums[2]) || 0;
            const a = nums[3] !== undefined ? parseFloat(nums[3]) : 1;
            return {r,g,b,a};
        }
        // fallback to default
        return {r:255,g:110,b:60,a:1};
    }

    // helpers for controls and persistence
    function rgbObjToHex(obj){
        const r = Math.max(0, Math.min(255, Math.round(obj.r || 0)));
        const g = Math.max(0, Math.min(255, Math.round(obj.g || 0)));
        const b = Math.max(0, Math.min(255, Math.round(obj.b || 0)));
        const to2 = (v) => v.toString(16).padStart(2,'0');
        return `#${to2(r)}${to2(g)}${to2(b)}`;
    }
    let persistTimeout = null;
    function persistConfigDebounced(){
        if(persistTimeout) clearTimeout(persistTimeout);
        persistTimeout = setTimeout(()=>{
            try{ localStorage.setItem('clockConfig', JSON.stringify(CONFIG)); }catch(e){}
        }, 700);
    }

    function updatePickers(){
        try{
            const litPicker = document.getElementById('lit-color-picker');
            const litInnerPicker = document.getElementById('lit-inner-picker');
            const offPicker = document.getElementById('off-color-picker');
            const simpleBgPicker = document.getElementById('simple-bg-picker');
            const simpleFgPicker = document.getElementById('simple-fg-picker');
            if(litPicker) litPicker.value = rgbObjToHex(parseColorToRgba(CONFIG.litColor));
            if(litInnerPicker) litInnerPicker.value = rgbObjToHex(parseColorToRgba(CONFIG.litInner));
            if(offPicker) offPicker.value = rgbObjToHex(parseColorToRgba(CONFIG.offColor));
            const initialBg = CONFIG.simpleBg || CONFIG.bgTop || CONFIG.bgBottom;
            if(simpleBgPicker) simpleBgPicker.value = rgbObjToHex(parseColorToRgba(initialBg));
            const initialFg = CONFIG.simpleFg || CONFIG.litColor;
            if(simpleFgPicker) simpleFgPicker.value = rgbObjToHex(parseColorToRgba(initialFg));
        }catch(e){}
    }

    function createDigit(){
        const d = document.createElement('div');
        d.className = 'digit';
        const segNames = ['a','b','c','d','e','f','g'];
        const segs = {};
        segNames.forEach(name => {
            const s = document.createElement('div');
            s.className = `seg ${name}`;
            d.appendChild(s);
            segs[name] = s;
        });
        return {el: d, segs};
    }

    function createColon(){
        const c = document.createElement('div');
        c.className = 'colon';
        const dotTop = document.createElement('div'); dotTop.className = 'dot';
        const dotBot = document.createElement('div'); dotBot.className = 'dot';
        c.appendChild(dotTop); c.appendChild(dotBot);
        return {el: c, dots: [dotTop, dotBot]};
    }

    function buildDisplay(cfg){
        // clear container
        container.innerHTML = '';
        digits = [];
        colons = [];

        // Structure depends on showSeconds
        // Always HH:MM and optionally :SS
        const structure = [];
        structure.push({type:'digit'}); // H tens
        structure.push({type:'digit'}); // H ones
        structure.push({type:'colon'});
        structure.push({type:'digit'}); // M tens
        structure.push({type:'digit'}); // M ones
        if(cfg.showSeconds){
            structure.push({type:'colon'});
            structure.push({type:'digit'}); // S tens
            structure.push({type:'digit'}); // S ones
        }

        structure.forEach(item => {
            if(item.type === 'digit'){
                const node = createDigit();
                container.appendChild(node.el);
                digits.push(node);
            } else if(item.type === 'colon'){
                const node = createColon();
                container.appendChild(node.el);
                colons.push(node);
            }
        });
    }

    function setDigit(node, char){
        const on = DIGITS[char] || [];
        Object.keys(node.segs).forEach(name => {
            node.segs[name].classList.toggle('on', on.includes(name));
        });
    }

    function updateOnce(){
        const now = new Date();
        let hours = now.getHours();
        if(CONFIG.timeFormat === 12){
            hours = hours % 12 || 12;
        }
        const hh = String(hours).padStart(2,'0');
        const mm = String(now.getMinutes()).padStart(2,'0');
        const ss = String(now.getSeconds()).padStart(2,'0');

        const chars = CONFIG.showSeconds ? [hh[0], hh[1], mm[0], mm[1], ss[0], ss[1]] : [hh[0], hh[1], mm[0], mm[1]];

        for(let i=0;i<digits.length;i++){
            const ch = chars[i] || ' ';
            setDigit(digits[i], ch);
        }

        if(CONFIG.blinkColon){
            const colonOn = (now.getSeconds() % 2) === 0;
            colons.forEach(c => c.dots.forEach(dot => dot.classList.toggle('on', colonOn)));
        } else {
            colons.forEach(c => c.dots.forEach(dot => dot.classList.add('on')));
        }
    }

    function startTicker(){
        stopTicker();
        updateOnce();
        ticker = setInterval(updateOnce, Math.max(50, CONFIG.updateInterval));
    }

    function stopTicker(){
        if(ticker) { clearInterval(ticker); ticker = null; }
    }

    // Public API: merge new settings, persist, reapply CSS and rebuild if needed
    function setClockConfig(newCfg){
        CONFIG = Object.assign({}, CONFIG, newCfg || {});
        try{ localStorage.setItem('clockConfig', JSON.stringify(CONFIG)); }catch(e){}
        applyCssVars(CONFIG);
        buildDisplay(CONFIG);
        startTicker();
        // toggle both html and body classes so early script + runtime stay consistent
        try{
            document.body.classList.toggle('simple', !CONFIG.renderComplex);
            document.documentElement.classList.toggle('simple', !CONFIG.renderComplex);
        }catch(e){}
        // sync pickers with updated config
        updatePickers();
    }

    // expose for console usage
    window.clockConfig = CONFIG;
    window.setClockConfig = (cfg) => { setClockConfig(cfg); window.clockConfig = CONFIG; };

    // initial apply
    applyCssVars(CONFIG);
    buildDisplay(CONFIG);
    startTicker();
    try{ 
        // sync classes
        document.body.classList.toggle('simple', !CONFIG.renderComplex);
        document.documentElement.classList.toggle('simple', !CONFIG.renderComplex);
    }catch(e){}

    // sync UI pickers with current config
    updatePickers();

    // Wire the render-mode toggle checkbox (if present) to the config
    try{
        const toggle = document.getElementById('render-mode-toggle');
        if(toggle){
            // set checked state from CONFIG
            toggle.checked = !!CONFIG.renderComplex;
            toggle.addEventListener('change', (ev) => {
                const checked = !!ev.target.checked;
                setClockConfig({ renderComplex: checked });
            });
        }
    }catch(e){}

    // Wire color picker inputs (if present) — update CSS vars immediately and persist debounced
    try{
        const litPicker = document.getElementById('lit-color-picker');
        const litInnerPicker = document.getElementById('lit-inner-picker');
        const offPicker = document.getElementById('off-color-picker');
        const simpleBgPicker = document.getElementById('simple-bg-picker');
        const simpleFgPicker = document.getElementById('simple-fg-picker');

        

        if(litPicker){
            litPicker.value = rgbObjToHex(parseColorToRgba(CONFIG.litColor));
            litPicker.addEventListener('input', e=>{
                const v = e.target.value;
                CONFIG.litColor = v;
                applyCssVars(CONFIG);
                // if user hasn't customized simple fg, keep it in sync with primary lit color
                if(!_simpleFgCustomized){
                    CONFIG.simpleFg = v;
                    document.documentElement.style.setProperty('--simple-fg', v);
                }
                persistConfigDebounced();
            });
        }
        if(litInnerPicker){
            litInnerPicker.value = rgbObjToHex(parseColorToRgba(CONFIG.litInner));
            litInnerPicker.addEventListener('input', e=>{
                const v = e.target.value;
                CONFIG.litInner = v;
                applyCssVars(CONFIG);
                persistConfigDebounced();
            });
        }
        if(offPicker){
            offPicker.value = rgbObjToHex(parseColorToRgba(CONFIG.offColor));
            offPicker.addEventListener('input', e=>{
                const v = e.target.value;
                CONFIG.offColor = v;
                applyCssVars(CONFIG);
                persistConfigDebounced();
            });
        }
        if(simpleBgPicker){
            const initialBg = CONFIG.simpleBg || CONFIG.bgTop || CONFIG.bgBottom;
            simpleBgPicker.value = rgbObjToHex(parseColorToRgba(initialBg));
            simpleBgPicker.addEventListener('input', e=>{
                const v = e.target.value;
                CONFIG.simpleBg = v;
                CONFIG.bgTop = v;
                applyCssVars(CONFIG);
                document.documentElement.style.setProperty('--simple-bg', v);
                persistConfigDebounced();
            });
        }
        if(simpleFgPicker){
            const initialFg = CONFIG.simpleFg || CONFIG.litColor;
            simpleFgPicker.value = rgbObjToHex(parseColorToRgba(initialFg));
            simpleFgPicker.addEventListener('input', e=>{
                const v = e.target.value;
                CONFIG.simpleFg = v;
                _simpleFgCustomized = true;
                applyCssVars(CONFIG);
                document.documentElement.style.setProperty('--simple-fg', v);
                persistConfigDebounced();
            });
        }
    }catch(e){}
});