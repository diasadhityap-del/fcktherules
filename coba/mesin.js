/* Mesin "Coba di badanmu": memakaikan kaos ke badan orang di kamera, seluruhnya di HP pembeli.
   Kaos yang sedang dipakai orang itu diwarnai ulang (lipatannya tetap asli), lalu sablon aslinya ditempel mengikuti badan.
   Tidak ada gambar kamera yang dikirim ke mana pun.

   Model (Google MediaPipe, Apache-2.0): baju.tflite = selfie_multiclass_256x256 yang dikecilkan ke float16 (16 MB -> 8 MB),
   pose = pose_landmarker_lite. */

const DI_SINI = new URL('.', import.meta.url).href;
const GSTATIC = 'https://www.gstatic.com/mediapipe/tasks-vision/1.5.0/';
// ukuran = byte setelah dibuka, hanya untuk angka persen
const BERKAS = {
    loader: { url: GSTATIC + 'vision_wasm_internal.js', ukuran: 345000, tipe: 'text/javascript' },
    wasm: { url: GSTATIC + 'vision_wasm_internal.wasm', ukuran: 13794000, tipe: 'application/wasm' },
    baju: { url: DI_SINI + 'baju.tflite', ukuran: 8285000 },
    pose: { url: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task', ukuran: 5778000 }
};
const GUDANG = 'coba-v1';   // sw.js tidak menghapus cache berawalan "coba-"

async function unduh(b, lapor) {
    let gudang = null, res = null;
    try { gudang = await caches.open(GUDANG); res = await gudang.match(b.url); } catch (e) { }
    if (!res) {
        res = await fetch(b.url);
        if (!res.ok) throw new Error(`${b.url} ${res.status}`);
        const simpan = res.clone();
        if (gudang) gudang.put(b.url, simpan).catch(() => { });
    }
    const potong = [], baca = res.body.getReader();
    for (let n = 0; ;) {
        const { done, value } = await baca.read();
        if (done) break;
        potong.push(value); n += value.length; lapor(Math.min(n, b.ukuran));
    }
    lapor(b.ukuran);
    return new Blob(potong, { type: b.tipe || 'application/octet-stream' });
}

/* Kanvas untuk model di GPU. Banyak GPU HP tidak bisa membaca balik satu saluran (RED, FLOAT) dan diam-diam memberi nol,
   sehingga kaosnya tidak pernah ditemukan. RGBA selalu bisa, jadi dibaca lewat itu. */
function kanvasGPU() {
    const k = typeof OffscreenCanvas === 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(1, 1), gl = k.getContext('webgl2', { antialias: false });
    if (!gl) return undefined;
    const baca = gl.readPixels.bind(gl); let s = null;
    gl.readPixels = (x, y, w, h, bentuk, tipe, isi, ...lain) => {
        if (bentuk !== gl.RED || tipe !== gl.FLOAT || !(isi instanceof Float32Array)) return baca(x, y, w, h, bentuk, tipe, isi, ...lain);
        if (s?.length !== w * h * 4) s = new Float32Array(w * h * 4);
        baca(x, y, w, h, gl.RGBA, gl.FLOAT, s); for (let i = 0, n = w * h; i < n; i++) isi[i] = s[i * 4];
    };
    return k;
}

// Sebelum memakai GPU: isi satu tekstur pecahan dengan 0,5 lalu baca balik. Kalau tidak kembali 0,5, pakai prosesor.
function gpuTerbaca() {
    const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) return false;
    const penuh = gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_color_buffer_half_float');
    const baik = [gl.R16F, ...(penuh ? [gl.R32F] : [])].every(f => {
        const s = new Float32Array(4);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texStorage2D(gl.TEXTURE_2D, 1, f, 1, 1); gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D), 0);
        gl.clearColor(.5, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, s);
        return Math.abs(s[0] - .5) < .01;
    });
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return baik;
}

let model = null;   // dipakai lagi kalau tombolnya ditekan lagi
export function siapkanModel(lapor = () => { }) {
    model ||= (async () => {
        const maju = {}, total = Object.values(BERKAS).reduce((a, b) => a + b.ukuran, 0);
        const isi = Object.fromEntries(await Promise.all(Object.entries(BERKAS).map(async ([k, b]) =>
            [k, await unduh(b, n => { maju[k] = n; lapor(Object.values(maju).reduce((a, x) => a + x, 0) / total); })])));
        const { ImageSegmenter, PoseLandmarker } = await import('./vision.js');
        const fileset = { wasmLoaderPath: URL.createObjectURL(isi.loader), wasmBinaryPath: URL.createObjectURL(isi.wasm) };
        const bufBaju = new Uint8Array(await isi.baju.arrayBuffer()), bufPose = new Uint8Array(await isi.pose.arrayBuffer());
        const buat = async delegate => ({
            buat, segmen: await ImageSegmenter.createFromOptions(fileset, { baseOptions: { modelAssetBuffer: bufBaju.slice(), delegate }, runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false, ...(delegate === 'GPU' && { canvas: kanvasGPU() }) }),
            pose: await PoseLandmarker.createFromOptions(fileset, { baseOptions: { modelAssetBuffer: bufPose.slice(), delegate }, runningMode: 'VIDEO', numPoses: 1 }),
            delegate
        });
        if (new URLSearchParams(location.search).get('mesin') === 'cpu' || !gpuTerbaca()) return buat('CPU');
        try { return await buat('GPU'); } catch (e) { console.warn('GPU tidak dipakai:', e); return buat('CPU'); }
    })();
    model.catch(() => { model = null; });
    return model;
}

/* GPU HP ini tidak memberi hasil yang benar: ganti isi m dengan model di prosesor. */
export function keCPU(m) { return m.pindah ||= m.buat('CPU').then(x => { m.segmen = x.segmen; m.pose = x.pose; m.delegate = 'CPU'; }); }

/* ---------- penghalus gerak (one euro) ---------- */
class Halus {
    constructor(min, beta) { this.min = min; this.beta = beta; this.x = null; this.d = 0; }
    isi(v, dt) {
        if (this.x === null) { this.x = v; return v; }
        const a = f => { const r = 2 * Math.PI * f * dt; return r / (r + 1); };
        this.d += a(1) * ((v - this.x) / dt - this.d);
        this.x += a(this.min + this.beta * Math.abs(this.d)) * (v - this.x);
        return this.x;
    }
}

/* ---------- shader ---------- */
const VS = `#version 300 es
in vec2 p; out vec2 uv; void main(){ uv=p*.5+.5; gl_Position=vec4(p,0.,1.); }`;
const LIN = `vec3 lin(vec3 c){return pow(c,vec3(2.2));} float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
// seberapa jauh dua warna kain: corak dan terang (lipatan hanya mengubah terang, jadi bobotnya kecil)
float beda(vec3 a,vec3 b,float t){ float x=lum(a)+.012,y=lum(b)+.012; return length(a/x-b/y)*.6+abs(log(x/y))*t; }`;
// uv (0,0) = kiri atas gambar, di semua tekstur
const FS_MASK = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D uFrame,uMask,uPrev; uniform vec4 uRoi; uniform float uAwal,uCampur;
void main(){
  vec3 c=textureLod(uFrame,uv,1.).rgb; vec2 q=(uv-uRoi.xy)/uRoi.zw; float s=0.,w=0.; vec2 t=floor(q*256.)+.5;
  for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){
    vec2 m=(t+vec2(x,y))/256.; vec2 d=(m-q)*256.; vec3 k=textureLod(uFrame,uRoi.xy+m*uRoi.zw,1.5).rgb-c;
    float g=exp(-dot(d,d)/4.5-dot(k,k)/.012)+1e-5; s+=g*texture(uMask,m).r; w+=g; }
  float n=s/w; if(any(lessThan(q,vec2(0.)))||any(greaterThan(q,vec2(1.)))) n=0.;
  float l=texture(uPrev,uv).r; float a=uAwal>.5?1.:mix(uCampur,1.,smoothstep(.08,.45,abs(n-l)));
  o=vec4(mix(l,n,a),0.,0.,1.); }`;
const FS_TERANG = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uFrame,uMask; uniform float uLuar; uniform vec3 uDasar; ${LIN}
void main(){ float a=texture(uMask,uv).r; vec3 c=lin(textureLod(uFrame,uv,1.).rgb);
  // gambar atau logo di kaos yang sedang dipakai tidak ikut dihitung
  float m=uLuar>.5?1.-smoothstep(.02,.12,a):smoothstep(.72,.96,a)*mix(1.,.01,smoothstep(.45,.85,beda(c,uDasar,.45))); o=vec4(c*m,m); }`;
const FS_KABUR = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uT; uniform vec2 uD;
void main(){ vec4 s=vec4(0.); float w=0.; for(int i=-6;i<=6;i++){ float g=exp(-float(i*i)/12.); s+=g*texture(uT,uv+uD*float(i)/3.); w+=g; } o=s/w; }`;
const VS_SABLON = `#version 300 es
in vec2 p; in vec2 t; in float f; out vec2 uv; out float vf; void main(){ uv=t; vf=f; gl_Position=vec4(p*2.-1.,0.,1.); }`;
const FS_SABLON = `#version 300 es
precision highp float; in vec2 uv; in float vf; out vec4 o; uniform sampler2D uT; void main(){ o=texture(uT,uv)*vf; }`;
const FS_AKHIR = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D uFrame,uMask,uHalus,uLebar,uLatar,uSablon;
uniform vec3 uWarna,uDasar; uniform float uTerang,uRata,uCermin,uKuat,uTirai; uniform vec3 uUjung; uniform vec2 uUk,uBahu,uTurun,uSamping;
${LIN}
vec3 warnaKaos(vec2 q){ vec4 a=texture(uHalus,q); return a.rgb/max(a.a,.004); }
float hal(vec2 q){ return lum(warnaKaos(q)); }
void main(){
  vec2 q=vec2(uCermin>.5?1.-uv.x:uv.x,1.-uv.y); vec3 v=texture(uFrame,q).rgb, c=lin(v);
  float m=texture(uMask,q).r; vec4 w=texture(uLebar,q), lt=texture(uLatar,q); vec3 F=warnaKaos(q), Bg=lt.rgb/max(lt.a,.004);
  // tepi: pisahkan warna kaos asli dari latar (atau kulit) di belakangnya, supaya tidak ada garis sisa warna lama
  float tepi=smoothstep(.01,.06,m)*(1.-smoothstep(.93,.99,m)); vec3 fb=F-Bg; float jauh=dot(fb,fb);
  float al=clamp(dot(c-Bg,fb)/max(jauh,1e-4),0.,1.), pas=smoothstep(.002,.02,jauh)*step(.02,lt.a)*step(.02,texture(uHalus,q).a);
  float am=smoothstep(.2,.6,m); am=mix(am,mix(al,1.,smoothstep(.55,.85,m)),tepi*pas);
  // ujung bawah kaos (uUjung dicari di ukurUjung): di sekitar garis itu yang ikut hanya yang warnanya sama dengan kaos
  float t=dot(q*uUk-uBahu,uTurun), s0=dot(q*uUk-uBahu,uSamping), s1=clamp(s0,-.55,.55);
  if(uUjung.x>0.){ float d=t-uUjung.x-s1*uUjung.y-s1*s1*uUjung.z, ikut=1.-smoothstep(.3,.6,beda(lin(textureLod(uFrame,q,2.5).rgb),uDasar,.55));
    am*=mix(ikut,1.,1.-smoothstep(-.012,-.002,d))*(1.-smoothstep(-.008,.008,d)); }
  // yang jauh di samping badan bukan kaosnya (kursi, orang lain)
  float sx=abs(s0); am*=1.-smoothstep(0.,.15,sx-mix(1.45,.82,smoothstep(.45,.7,t)));
  am*=uKuat; if(uTirai<1.) am*=1.-smoothstep(uTirai*2.2-.25,uTirai*2.2,t+.35);
  vec3 belakang=mix(c,Bg,tepi*pas*smoothstep(.05,.35,am)*step(am,.995));
  float L=lum(c),e=.007,S=lum(F),B=lum(w.rgb)/max(w.a,.004);
  float polos=1.-smoothstep(.45,.85,beda(c,uDasar,.45));
  float serat=mix(1.,clamp((L+.02)/(S+.02),.75,1.25),polos), lipat=clamp((S+e)/(B+e),.5,1.5), luas=clamp((B+e)/(uRata+e),.45,1.7);
  float gelap=1.-smoothstep(.02,.25,lum(uWarna)), bentuk=mix(mix(.84,.86,gelap),1.,smoothstep(.45,.97,w.a));
  float bayang=pow(serat,.75)*pow(lipat,1.3)*pow(luas,.75)*bentuk;
  vec3 rona=lin(textureLod(uFrame,vec2(.5),12.).rgb); rona=mix(vec3(1.),rona/max(lum(rona),.02),.3);   // warna lampu ruangan
  vec3 kain=uWarna*rona*uTerang*bayang; kain+=gelap*uTerang*.012*smoothstep(.95,1.6,lipat*luas); kain=mix(kain,1.-exp(-kain*1.35),1.-gelap);
  // sablon ikut bergeser sedikit mengikuti lipatan
  vec2 px=max(uUk.x,uUk.y)/uUk/140.; vec2 g=vec2(hal(q+vec2(px.x,0.))-hal(q-vec2(px.x,0.)),hal(q+vec2(0.,px.y))-hal(q-vec2(0.,px.y)))/(B+.03);
  g*=1.-smoothstep(.35,.8,length(g)); vec4 s=texture(uSablon,q-clamp(g,-.4,.4)*px*1.2);
  if(s.a>.003){ vec3 tinta=lin(s.rgb/s.a)*mix(vec3(1.),rona,.6)*uTerang*bentuk*pow(serat,.4)*pow(lipat,.8)*pow(luas,.7)*.97; kain=mix(kain,tinta,s.a); }
  o=vec4(pow(mix(belakang,kain,am),vec3(1./2.2)),1.); }`;

export class Mesin {
    constructor(canvas) {
        this.canvas = canvas;
        const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true });
        if (!gl) throw new Error('webgl2');
        this.setengah = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
        gl.getExtension('OES_texture_float_linear');
        const buat = (v, f) => {
            const p = gl.createProgram();
            for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
                const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x);
                if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x));
                gl.attachShader(p, x);
            }
            gl.bindAttribLocation(p, 0, 'p'); gl.bindAttribLocation(p, 1, 't'); gl.bindAttribLocation(p, 2, 'f');
            gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
            const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
            return { p, u };
        };
        this.prog = { mask: buat(VS, FS_MASK), terang: buat(VS, FS_TERANG), kabur: buat(VS, FS_KABUR), sablon: buat(VS_SABLON, FS_SABLON), akhir: buat(VS, FS_AKHIR) };
        this.kotak = gl.createVertexArray(); gl.bindVertexArray(this.kotak);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        const [nx, ny] = this.jala = [24, 16], idx = [];
        for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const a = y * (nx + 1) + x; idx.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1); }
        this.vjala = gl.createVertexArray(); gl.bindVertexArray(this.vjala); this.bjala = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.bjala);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW); this.nidx = idx.length;
        [[0, 2, 0], [1, 2, 8], [2, 1, 16]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 20, o); });
        gl.bindVertexArray(null);
        gl.disable(gl.DEPTH_TEST); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        this.tFrame = this.tekstur(gl.LINEAR_MIPMAP_LINEAR); this.tMask = this.tekstur(); this.tDesain = this.tekstur(gl.LINEAR_MIPMAP_LINEAR);
        const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameteri(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 4);
        this.kecil = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }); this.kctx = this.kecil.getContext('2d', { willReadFrequently: true });
        this.beku = document.createElement('canvas'); this.bctx = this.beku.getContext('2d', { alpha: false });
        this.warna = [.03, .03, .032]; this.desain = null; this.dt = .033; this.cermin = true; this.bersih();
    }
    tekstur(min) {
        const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min || gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return t;
    }
    layar(w, h, setengah) {
        const gl = this.gl, t = this.tekstur(); w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
        if (setengah && this.setengah) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
        else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        return { t, f, w, h };
    }
    bersih() { this.halus = {}; this.roi = null; this.awal = true; this.ada = 0; this.badan = null; this.kosong = 0; this.kerah = undefined; }
    ukur(w, h) {
        if (this.W === w && this.H === h) return;
        const gl = this.gl;
        Object.values(this.l || {}).forEach(x => { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); });
        this.W = w; this.H = h; this.canvas.width = w; this.canvas.height = h; const k = 720 / Math.max(w, h);
        const L = (s, x) => this.layar(w * s, h * s, x), a = Math.min(1, k * .9), b = Math.min(1, k * .4), c = Math.min(1, k * .16);
        this.l = { m0: L(a), m1: L(a), h0: L(b, 1), h1: L(b, 1), l0: L(b, 1), l1: L(b, 1), b0: L(c, 1), b1: L(c, 1), s: L(1) };
        this.bersih();
    }
    /* gambar = HTMLImageElement desain transparan. Posisi di kanvas desain (1200x1714) dipakai apa adanya, hanya diketengahkan. */
    pasangDesain(gambar) {
        const gl = this.gl;
        if (!gambar) { this.desain = null; return; }
        const w = gambar.naturalWidth, h = gambar.naturalHeight, k = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = k.getContext('2d', { willReadFrequently: true });
        x.drawImage(gambar, 0, 0);
        const d = x.getImageData(0, 0, w, h).data; let x0 = w, x1 = 0, y0 = h, y1 = 0;
        for (let j = 0; j < h; j += 2) for (let i = 0; i < w; i += 2) if (d[(j * w + i) * 4 + 3] > 40) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
        if (x1 <= x0) { this.desain = null; return; }
        const pw = x1 - x0 + 2, ph = y1 - y0 + 2, p = Object.assign(document.createElement('canvas'), { width: pw + 8, height: ph + 8 });
        p.getContext('2d').drawImage(k, x0, y0, pw, ph, 4, 4, pw, ph);
        gl.bindTexture(gl.TEXTURE_2D, this.tDesain); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, p); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D);
        this.desain = { lebar: p.width / w, tinggi: p.height / w, atas: y0 / w };   // dalam satuan lebar kanvas desain
    }
    k(tau) { return 1 - Math.exp(-this.dt / tau); }   // seberapa cepat nilai lama ditinggalkan, sama di HP cepat dan lambat
    f(nama, v, dt, min = 1.4, beta = .02) { return (this.halus[nama] ||= new Halus(min, beta)).isi(v, dt); }

    /* Badan: titik bahu dan pinggul -> bidang dada 3D */
    baca(hasil, dt) {
        const lm = hasil.landmarks?.[0], wl = hasil.worldLandmarks?.[0], { W, H } = this;
        if (!lm || !wl || Math.min(lm[11].visibility ?? 1, lm[12].visibility ?? 1) < .35) { this.ada = Math.max(0, this.ada - dt * 4); if (!this.ada) { this.halus = {}; this.badan = null; } return; }
        this.ada = Math.min(1, this.ada + dt * 5);
        const px = i => [lm[i].x * W, lm[i].y * H], t = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, ((a[2] || 0) + (b[2] || 0)) / 2], w = i => [wl[i].x, wl[i].y, wl[i].z];
        const bahu = t(px(11), px(12)), pinggul = t(px(23), px(24)), wb = t(w(11), w(12)), wp = t(w(23), w(24));
        const pinggulY = (lm[23].y + lm[24].y) / 2, yakin = Math.min(1, Math.max(0, Math.min((lm[23].visibility + lm[24].visibility) / 2 * 1.4 - .5, (1.04 - pinggulY) * 8)));
        let X = w(11).map((v, i) => v - w(12)[i]), D = wp.map((v, i) => v - wb[i]);
        const p2 = [px(11)[0] - px(12)[0], px(11)[1] - px(12)[1]], d2 = [pinggul[0] - bahu[0], pinggul[1] - bahu[1]];
        const kx = X[0] * X[0] + X[1] * X[1], kd = (D[0] * D[0] + D[1] * D[1]) * yakin;
        let skala = (p2[0] * X[0] + p2[1] * X[1] + (d2[0] * D[0] + d2[1] * D[1]) * yakin) / (kx + kd + 1e-6);
        X = X.map((v, i) => this.f('x' + i, i === 2 ? v * .9 : v, dt, i === 2 ? .7 : 1.6, i === 2 ? .8 : 1.5));
        // arah turun: dari pinggul kalau terlihat, kalau tidak tegak lurus garis bahu
        const lx = Math.hypot(...X), nx = X.map(v => v / lx), dn = Math.hypot(...D) || 1; D = D.map(v => v / dn);
        const tegak = [-nx[1] * nx[0], 1 - nx[1] * nx[1], -nx[1] * nx[2]]; D = D.map((v, i) => v * yakin + tegak[i] * (1 - yakin));
        const pr = D[0] * nx[0] + D[1] * nx[1] + D[2] * nx[2]; D = D.map((v, i) => this.f('d' + i, v - pr * nx[i], dt, i === 2 ? .6 : 1.4, 1)); const ld = Math.hypot(...D); D = D.map(v => v / ld);
        const F = [D[1] * nx[2] - D[2] * nx[1], D[2] * nx[0] - D[0] * nx[2], D[0] * nx[1] - D[1] * nx[0]];   // ke depan dada (z negatif = ke kamera)
        skala = this.f('s', skala, dt, 1.2, .01);
        this.badan = { b: [this.f('bx', bahu[0], dt, 1.8, .012), this.f('by', bahu[1], dt, 1.8, .012)], X: nx, D, F, lebar: this.f('l', lx, dt, .25, .1), skala, torso: this.f('t', Math.min(.62, Math.max(.4, dn)), dt, .3, .1), yakin: this.f('y', yakin, dt, 1, 0) };
        // kotak pandang untuk model baju: kepala sampai paha, dihaluskan supaya masknya tenang
        const sisi = Math.min(Math.max(W, H), Math.max(1.0 * skala, 40)), cx = bahu[0] + D[0] * .2 * skala, cy = bahu[1] + D[1] * .2 * skala;
        const r = [cx - sisi / 2, cy - sisi / 2, sisi]; this.roi = this.roi ? this.roi.map((v, i) => v + (r[i] - v) * this.k(.1)) : r;
    }
    /* Terang kulit (perkiraan cahaya ruangan), terang kaos, dan warna dasar kaos yang sedang dipakai (nilai tengah, jadi logo tidak ikut).
       Dibaca dari gambar 256x256 yang sama dengan masukan model. */
    ukurCahaya(kain, kulit) {
        const d = this.kctx.getImageData(0, 0, 256, 256).data, b = this.badan, r = this.r, lin = v => Math.pow(v / 255, 2.2), hist = [0, 1, 2].map(() => new Uint32Array(256)); let n = 0, ks = 0, kn = 0;
        const batas = b ? (b.b[1] + b.D[1] * b.torso * .8 * b.skala - r[1]) / r[2] * 256 : 256;
        for (let i = 0; i < 65536; i += 5) {
            const o = i * 4;
            if (kain[i] > .8 && (i >> 8) < batas) { for (let z = 0; z < 3; z++) hist[z][d[o + z]]++; n++; }
            if (kulit[i] > .8) { ks += .2126 * lin(d[o]) + .7152 * lin(d[o + 1]) + .0722 * lin(d[o + 2]); kn++; }
        }
        const h = (k, v) => this[k] = this[k] === undefined ? v : this[k] + (v - this[k]) * this.k(.26);
        if (n > 60) {
            const t = hist.map(x => { let q = 0, v = 0; while (q < n / 2) q += x[v++]; return lin(v); });
            this.dasar = this.dasar ? this.dasar.map((v, i) => v + (t[i] - v) * this.k(.26)) : t; h('rata', .2126 * t[0] + .7152 * t[1] + .0722 * t[2]);
        }
        if (kn > 20) h('cahaya', Math.min(1.12, Math.max(.5, ks / kn / .25)));
        // dada orangnya harus terbaca sebagai kain; kalau terus kosong, hasil modelnya salah (lihat putaran di coba.js)
        let dada = 0; if (b) for (let y = 1; y <= 6; y++) for (let x = -3; x <= 3; x++) {
            const p = (b.b[0] + (b.X[0] * x * .1 * b.lebar + b.D[0] * y * .08 * b.torso) * b.skala - r[0]) / r[2] * 256, q = (b.b[1] + (b.X[1] * x * .1 * b.lebar + b.D[1] * y * .08 * b.torso) * b.skala - r[1]) / r[2] * 256;
            dada += kain[Math.min(255, Math.max(0, q | 0)) * 256 + Math.min(255, Math.max(0, p | 0))] / 42;
        }
        // kerah: dari garis bahu ke bawah, tempat kain mulai terus-menerus (satuan lebar bahu)
        if (b) for (let y = -.3, urut = 0; y < .7; y += .02) {
            const p = (b.b[0] + b.D[0] * y * b.lebar * b.skala - r[0]) / r[2] * 256 | 0, q = (b.b[1] + b.D[1] * y * b.lebar * b.skala - r[1]) / r[2] * 256 | 0;
            urut = p > 0 && q > 0 && p < 255 && q < 256 && kain[q * 256 + p] > .5 ? urut + 1 : 0; if (urut === 4) { h('kerah', y - .06); break; }
        }
        this.dada = dada; this.kosong = b && !(dada > .15) ? this.kosong + 1 : 0;
        if (b && b.yakin > .3) this.ukurUjung(d, kain, lin);
    }
    /* Ujung bawah kaos: baris badan (0 = bahu, 1 = pinggul) tempat warnanya paling berubah. Tanpa perubahan jelas dipakai 1,08. */
    ukurUjung(d, kain, lin) {
        const b = this.badan, r = this.r, baris = [], T0 = .7, DT = .02, N = 36;
        for (let k = 0; k < N; k++) {
            const y = (T0 + k * DT) * b.torso, c = [0, 0, 0]; let n = 0;
            for (let j = -6; j <= 6; j++) {
                const x = j / 6 * b.lebar * .3, px = Math.round((b.b[0] + (b.X[0] * x + b.D[0] * y) * b.skala - r[0]) / r[2] * 256), py = Math.round((b.b[1] + (b.X[1] * x + b.D[1] * y) * b.skala - r[1]) / r[2] * 256), i = py * 256 + px;
                if (px < 0 || py < 0 || px > 255 || py > 255 || kain[i] < .6) continue;
                for (let z = 0; z < 3; z++) c[z] += Math.log(lin(d[i * 4 + z]) + .008); n++;
            }
            baris.push(n > 3 ? c.map(v => v / n) : null);
        }
        const rata = (a, z) => { const x = baris.slice(a, z).filter(Boolean); return x.length > 2 ? [0, 1, 2].map(i => x.reduce((q, v) => q + v[i], 0) / x.length) : null; };
        let di = 1.08, besar = .22;
        for (let k = 5; k < N - 5; k++) { const p = rata(k - 5, k), q = rata(k, k + 5); if (!p || !q) continue; const g = Math.hypot(...p.map((v, i) => v - q[i])); if (g > besar) { besar = g; di = T0 + k * DT; } }
        // lengkung ujungnya: cari perubahan yang sama per kolom di dekat baris itu, lalu cocokkan garis t = di + e + f s + h s2
        const [tx, ty, sx, sy] = this.sumbu(b), A = [[.25, 0, 0], [0, .04, 0], [0, 0, .012]], B = [0, 0, 0]; di -= .01;
        if (besar > .22) for (let j = -5; j <= 5; j++) {
            const kol = []; let g1 = .3, t1 = 0, s1 = 0;
            for (let k = 0; k <= 24; k++) {
                const y = (di - .12 + k * .01) * b.torso, x = j / 5 * b.lebar * .46, X = b.b[0] + (b.X[0] * x + b.D[0] * y) * b.skala, Y = b.b[1] + (b.X[1] * x + b.D[1] * y) * b.skala;
                const px = Math.round((X - r[0]) / r[2] * 256), py = Math.round((Y - r[1]) / r[2] * 256), i = py * 256 + px, c = [0, 0, 0]; let n = 0;
                if (px > 0 && py >= 0 && px < 255 && py < 256) for (let q = i - 1; q <= i + 1; q++) if (kain[q] > .6) { for (let z = 0; z < 3; z++) c[z] += Math.log(lin(d[q * 4 + z]) + .008); n++; }
                kol.push(n ? [c.map(v => v / n), (X - b.b[0]) * tx + (Y - b.b[1]) * ty, (X - b.b[0]) * sx + (Y - b.b[1]) * sy] : null);
            }
            for (let k = 4; k <= 21; k++) {
                const p = kol.slice(k - 4, k), q = kol.slice(k, k + 4); if (p.includes(null) || q.includes(null)) continue;
                const g = Math.hypot(...[0, 1, 2].map(z => (p.reduce((v, e) => v + e[0][z], 0) - q.reduce((v, e) => v + e[0][z], 0)) / 4)) * (1 - Math.abs(k - 12) * .03);
                if (g > g1) { g1 = g; t1 = (kol[k - 1][1] + kol[k][1]) / 2 - di; s1 = kol[k][2]; }
            }
            if (g1 > .3) { const v = [1, s1, s1 * s1], w = Math.min(1, g1); for (let m = 0; m < 3; m++) { B[m] += w * v[m] * t1; for (let n = 0; n < 3; n++) A[m][n] += w * v[m] * v[n]; } }
        }
        for (let m = 0; m < 3; m++) for (let n = m + 1; n < 3; n++) { const q = A[n][m] / A[m][m]; for (let z = m; z < 3; z++) A[n][z] -= q * A[m][z]; B[n] -= q * B[m]; }
        const h = B[2] / A[2][2], f = (B[1] - A[1][2] * h) / A[1][1], e = (B[0] - A[0][1] * f - A[0][2] * h) / A[0][0], u = [di + e, f, h];
        this.ujung = this.ujung ? this.ujung.map((v, i) => v + (u[i] - v) * this.k(.2)) : u;
    }
    /* Pengali piksel -> [turun x, turun y, samping x, samping y]: turun 0 = bahu, 1 = pinggul; samping +-0,5 = sendi bahu */
    sumbu({ D, torso, lebar, skala }) { const tb = torso * skala * Math.max(.2, D[0] ** 2 + D[1] ** 2), sp = Math.hypot(D[0], D[1]) * lebar * skala; return [D[0] / tb, D[1] / tb, D[1] / sp, -D[0] / sp]; }
    lukis(p, target, tex, u) {
        const gl = this.gl; gl.useProgram(p.p); gl.bindFramebuffer(gl.FRAMEBUFFER, target?.f || null); gl.viewport(0, 0, target?.w || this.W, target?.h || this.H);
        Object.entries(tex).forEach(([k, t], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(p.u[k], i); });
        Object.entries(u).forEach(([k, v]) => { if (p.u[k]) Array.isArray(v) ? gl[`uniform${v.length}f`](p.u[k], ...v) : gl.uniform1f(p.u[k], v); });
    }
    segi() { this.gl.bindVertexArray(this.kotak); this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4); }

    /* Satu gambar kamera: baca pose dan kain, lalu gambar hasilnya. Hasilnya selalu dari gambar yang sama, jadi kaos tidak tertinggal gerakan. */
    proses(video, m, waktu) {
        const gl = this.gl, w = video.videoWidth, h = video.videoHeight; if (!w) return;
        this.ukur(w, h); const dt = this.dt = Math.min(1, Math.max(.008, (waktu - (this.lalu || waktu - 33)) / 1000)); this.lalu = waktu;
        // satu gambar dibekukan dulu: di HP lambat videonya sudah maju sebelum kedua model selesai
        const g = this.beku; if (g.width !== w || g.height !== h) { g.width = w; g.height = h; } this.bctx.drawImage(video, 0, 0);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tFrame); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, g); gl.generateMipmap(gl.TEXTURE_2D);
        this.baca(m.pose.detectForVideo(g, waktu), dt);
        this.r = this.roi || [0, 0, Math.max(w, h)];
        const r = this.r; this.kctx.fillStyle = '#777'; this.kctx.fillRect(0, 0, 256, 256); this.kctx.drawImage(g, r[0], r[1], r[2], r[2], 0, 0, 256, 256);
        m.segmen.segmentForVideo(this.kecil, waktu, x => {
            const c = x.confidenceMasks, kain = c[4].getAsFloat32Array(), kulit = c[3].getAsFloat32Array(), b = this.b8 ||= new Uint8Array(65536);
            for (let i = 0; i < 65536; i++) b[i] = kain[i] * 255;
            gl.bindTexture(gl.TEXTURE_2D, this.tMask); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, b);
            this.ukurCahaya(kain, kulit);
        });
        this.gambar();
    }
    gambar() {
        const gl = this.gl, { W, H, l, badan: b, r } = this; if (!l || !r) return;
        gl.disable(gl.BLEND);
        this.lukis(this.prog.mask, l.m1, { uFrame: this.tFrame, uMask: this.tMask, uPrev: l.m0.t }, { uRoi: [r[0] / W, r[1] / H, r[2] / W, r[2] / H], uAwal: this.awal ? 1 : 0, uCampur: this.k(.055) }); this.segi(); this.awal = false;
        [l.m0, l.m1] = [l.m1, l.m0];
        const badanPx = b ? b.lebar * b.skala : W * .3, blur = (a, z, sig) => { for (const [s, t, d] of [[a, z, [sig / W, 0]], [z, a, [0, sig / H]]]) { this.lukis(this.prog.kabur, t, { uT: s.t }, { uD: d }); this.segi(); } };
        for (const [a, z, sig, luar] of [[l.h0, l.h1, badanPx * .022, 0], [l.l0, l.l1, badanPx * .03, 1], [l.b0, l.b1, badanPx * .13, 0]]) {
            this.lukis(this.prog.terang, a, { uFrame: this.tFrame, uMask: l.m0.t }, { uLuar: luar, uDasar: this.dasar || [.2, .2, .2] }); this.segi(); blur(a, z, sig);
        }
        // sablon
        gl.bindFramebuffer(gl.FRAMEBUFFER, l.s.f); gl.viewport(0, 0, l.s.w, l.s.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        if (b && this.desain) this.gambarSablon(b);
        const sb = b ? this.sumbu(b) : [0, 0, 0, 0];
        this.lukis(this.prog.akhir, null, { uFrame: this.tFrame, uMask: l.m0.t, uHalus: l.h0.t, uLebar: l.b0.t, uLatar: l.l0.t, uSablon: l.s.t }, {
            uWarna: this.warna, uDasar: this.dasar || [.2, .2, .2], uTerang: Math.max(this.cahaya ?? .85, this.warna[1] > .4 ? .74 : 0), uRata: this.rata ?? .2, uCermin: this.cermin ? 1 : 0, uKuat: b ? this.ada : 0, uTirai: this.tirai ?? 1,
            uUk: [W, H], uBahu: b ? b.b : [0, 0], uTurun: sb.slice(0, 2), uSamping: sb.slice(2), uUjung: b && b.yakin > .3 && this.ujung || [0, 0, 0]
        }); this.segi();
    }
    gambarSablon({ b, X, D, F, lebar, skala }) {
        const gl = this.gl, [nx, ny] = this.jala, d = this.desain, v = new Float32Array((nx + 1) * (ny + 1) * 5), a = lebar * .56, c = .115, K = Mesin.K;
        const lk = lebar * K.lebar, ld = lk * d.lebar, tinggi = lk * d.tinggi, biasa = K.atas * lebar + lk * d.atas, atas = Math.max(biasa, Math.min(biasa + .22 * lebar, ((this.kerah ?? -1) + .09) * lebar));   // tidak pernah menindih kerah
        for (let i = 0; i <= nx; i++) {
            let s = (i / nx - .5) * ld, th = 0; for (let k = 0, n = 12; k < n; k++) th += s / n / Math.hypot(a * Math.cos(th), c * Math.sin(th));   // panjang di permukaan dada -> sudut
            const sx = a * Math.sin(th), sz = c * Math.cos(th), nn = Math.hypot(Math.sin(th) / a, Math.cos(th) / c), n1 = Math.sin(th) / a / nn, n2 = Math.cos(th) / c / nn, hadap = -(X[2] * n1 + F[2] * n2), f = Math.min(1, Math.max(0, (hadap - .08) / .22));
            for (let j = 0; j <= ny; j++) {
                const y = atas + tinggi * j / ny, P = k => X[k] * sx + D[k] * y + F[k] * sz, z = 1 / (1 + P(2) / 2.2), o = (j * (nx + 1) + i) * 5;
                v[o] = (b[0] + P(0) * skala * z) / this.W; v[o + 1] = (b[1] + P(1) * skala * z) / this.H; v[o + 2] = this.cermin ? 1 - i / nx : i / nx; v[o + 3] = j / ny; v[o + 4] = f;
            }
        }
        gl.useProgram(this.prog.sablon.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tDesain); gl.uniform1i(this.prog.sablon.u.uT, 0);
        gl.bindVertexArray(this.vjala); gl.bindBuffer(gl.ARRAY_BUFFER, this.bjala); gl.bufferData(gl.ARRAY_BUFFER, v, gl.DYNAMIC_DRAW); gl.drawElements(gl.TRIANGLES, this.nidx, gl.UNSIGNED_SHORT, 0); gl.disable(gl.BLEND);
    }
}
// Ukuran sablon terhadap jarak sendi bahu. Disetel dari patokan pemilik: lebar 0,71 x jarak jahitan lengan.
Mesin.K = { lebar: 1.16, atas: -.1 };
