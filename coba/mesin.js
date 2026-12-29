/* Mesin "Coba di badanmu": memakaikan kaos ke badan orang di kamera, seluruhnya di HP pembeli.
   Kaos polos dari foto sungguhan dipasang mengikuti badan, kaos yang sedang dipakai diwarnai sama supaya tepinya menyatu,
   lalu sablon aslinya ditempel dengan ukuran dan letak dari game.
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
    kaos: { url: DI_SINI + 'polos.bin', ukuran: 29000 }, kain: { url: DI_SINI + 'polos.webp', ukuran: 23000 },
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
        const { PoseLandmarker } = await import('./vision.js'), berkas = berkasModel(isi), bufPose = new Uint8Array(await isi.pose.arrayBuffer());
        const kaos = { bin: await isi.kaos.arrayBuffer(), kain: await createImageBitmap(isi.kain) }, cara = new URLSearchParams(location.search).get('mesin') || '';
        const buat = async delegate => {
            const pose = await PoseLandmarker.createFromOptions(fileset(berkas), { baseOptions: { modelAssetBuffer: bufPose.slice(), delegate }, runningMode: 'VIDEO', numPoses: 1 });
            const kain = await (cara.includes('satu') ? Promise.reject(new Error('satu utas')) : pekerja(berkas, delegate)).catch(e => { console.warn('coba: tanpa utas kedua,', e.message); return diSini(berkas, delegate); });
            return { buat, kaos, kain, pose, delegate };
        };
        if (cara.includes('cpu') || !gpuTerbaca()) return buat('CPU');
        try { return await buat('GPU'); } catch (e) { console.warn('GPU tidak dipakai:', e); return buat('CPU'); }
    })();
    model.catch(() => { model = null; });
    return model;
}

/* GPU HP ini tidak memberi hasil yang benar: ganti isi m dengan model di prosesor. */
export function keCPU(m) { return m.pindah ||= m.buat('CPU').then(x => { m.kain.tutup(); m.kain = x.kain; m.pose = x.pose; m.delegate = 'CPU'; }); }

/* Model kain. berkas = Blob, jadi bisa dikirim ke utas lain. Hasilnya 256x256x4: kain, kulit muka, kulit badan, rambut (sampai 1) atau benda (sampai 0,5). */
const berkasModel = isi => ({ loader: isi.loader, wasm: isi.wasm, baju: isi.baju });
const fileset = b => ({ wasmLoaderPath: b.jalurLoader ||= URL.createObjectURL(b.loader), wasmBinaryPath: b.jalurWasm ||= URL.createObjectURL(b.wasm) });
export async function buatKain(berkas, delegate) {
    const { ImageSegmenter } = await import('./vision.js');
    const s = await ImageSegmenter.createFromOptions(fileset({ ...berkas }), { baseOptions: { modelAssetBuffer: new Uint8Array(await berkas.baju.arrayBuffer()), delegate }, runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false, ...(delegate === 'GPU' && { canvas: kanvasGPU() }) });
    const cari = (gambar, waktu) => {
        const b = new Uint8Array(262144);
        s.segmentForVideo(gambar, waktu, x => {
            const [, rambut, badan, muka, kain, lain] = x.confidenceMasks.map(c => c.getAsFloat32Array());
            for (let i = 0, o = 0; i < 65536; i++) { b[o++] = kain[i] * 255; b[o++] = muka[i] * 255; b[o++] = badan[i] * 255; b[o++] = Math.max(rambut[i], lain[i] * .5) * 255; }
        });
        return b;
    };
    cari(new ImageData(256, 256), 0);   // pemanasan: gambar pertama selalu paling lama
    return cari;
}
async function diSini(berkas, delegate) {
    const f = await buatKain(berkas, delegate);
    return { sibuk: false, tutup() { }, minta(gambar, waktu, jadi) { const t = performance.now(), b = f(gambar, waktu); jadi(b, performance.now() - t); } };
}
function pekerja(berkas, delegate) {
    return new Promise((ok, no) => {
        const w = new Worker(new URL('pekerja.js', import.meta.url)), batal = setTimeout(() => { w.terminate(); no(new Error('pekerja terlalu lama')); }, 25000); let jadi = null;
        const m = { sendiri: true, sibuk: false, galat: null, tutup: () => w.terminate(), minta(gambar, waktu, f) { m.sibuk = true; jadi = f; w.postMessage({ gambar, waktu }); } };
        const salah = e => { m.galat = new Error(e); m.sibuk = false; clearTimeout(batal); w.terminate(); no(m.galat); };
        w.onerror = e => { e.preventDefault?.(); salah(e.message || 'pekerja'); };
        w.onmessage = ({ data: d }) => { if (d.galat) return salah(d.galat); if (d.siap) { clearTimeout(batal); return ok(m); } m.sibuk = false; jadi(d.b, d.ms); };
        w.postMessage({ siap: delegate, mesin: import.meta.url, berkas });
    });
}

// matriks putar (kolom dulu) dari arah a ke arah b
function putar(a, b) {
    const c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2], [x, y, z] = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], k = 1 / Math.max(.05, 1 + c);
    return [c + x * x * k, x * y * k + z, x * z * k - y, x * y * k - z, c + y * y * k, y * z * k + x, x * z * k + y, y * z * k - x, c + z * z * k];
}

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

/* Gerak badan antara dua gambar kecil (terang 0..255), dihitung dari gambarnya sendiri: geser x, geser y, membesar.
   Ini yang membuat sablon menempel; titik badan dari model bergetar sedikit di setiap gambar, jadi hanya dipakai untuk meluruskan pelan-pelan.
   berat = seberapa yakin titik itu bagian badan. Lucas-Kanade bertingkat, dengan satu bilangan untuk lampu yang berubah. */
function setengah(a, w, h) { const W = w >> 1, H = h >> 1, b = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = 2 * y * w + 2 * x; b[y * W + x] = (a[i] + a[i + 1] + a[i + w] + a[i + w + 1]) / 4; } return b; }
function gerakBadan(A, B, berat, w, h) {
    const T = [[A, B, berat, w, h]]; for (let i = 0; i < 2; i++) { const [a, b, q, x, y] = T[0]; T.unshift([setengah(a, x, y), setengah(b, x, y), setengah(q, x, y), x >> 1, y >> 1]); }
    const u = [0, 0, 0, 0]; let e0 = 0, e1 = 0;
    for (const [a, b, q, w, h] of T) {
        u[0] *= 2; u[1] *= 2; if (w === T[0][3]) u[0] = u[1] = 0;
        for (let k = 0; k < 5; k++) {
            const M = new Float64Array(20); e0 = e1 = 0;
            for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
                const i = y * w + x; if (q[i] < .05) continue;
                const dx = (x - w / 2) / w, dy = (y - h / 2) / w, X = x + u[0] + u[2] * dx * w, Y = y + u[1] + u[2] * dy * w, x0 = X | 0, y0 = Y | 0; if (X < 0 || Y < 0 || x0 > w - 2 || y0 > h - 2) continue;
                const fx = X - x0, fy = Y - y0, j = y0 * w + x0, v = (b[j] * (1 - fx) + b[j + 1] * fx) * (1 - fy) + (b[j + w] * (1 - fx) + b[j + w + 1] * fx) * fy;
                const gx = (a[i + 1] - a[i - 1]) / 2, gy = (a[i + w] - a[i - w]) / 2, e = v + u[3] - a[i], p = q[i] / (1 + e * e / 200), J = [gx, gy, (gx * dx + gy * dy) * w, 1];
                for (let m = 0; m < 4; m++) { const c = p * J[m]; for (let n = m; n < 4; n++) M[m * 5 + n] += c * J[n]; M[m * 5 + 4] -= c * e; }
                const d = b[i] - a[i]; e0 += q[i] * Math.min(900, d * d); e1 += q[i] * Math.min(900, e * e);
            }
            M[0] += 20; M[6] += 20; M[12] += 200; M[18] += 1;
            for (let m = 0; m < 4; m++) for (let n = 0; n < m; n++) M[m * 5 + n] = M[n * 5 + m];
            for (let m = 0; m < 4; m++) for (let n = m + 1; n < 4; n++) { const c = M[n * 5 + m] / M[m * 6]; for (let z = m; z < 5; z++) M[n * 5 + z] -= c * M[m * 5 + z]; }
            const d = [0, 0, 0, 0]; for (let m = 3; m >= 0; m--) { let c = M[m * 5 + 4]; for (let n = m + 1; n < 4; n++) c -= M[m * 5 + n] * d[n]; d[m] = c / M[m * 6]; u[m] += d[m]; }
            if (Math.hypot(d[0], d[1]) < .01) break;
        }
    }
    return e1 <= e0 && Math.hypot(u[0], u[1]) < w * .3 && Math.abs(u[2]) < .25 ? [u[0] / w, u[1] / w, 1 + u[2]] : null;   // geseran dalam satuan lebar gambar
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
uniform sampler2D uFrame,uMask,uPrev; uniform vec4 uRoi; uniform float uAwal,uCampur,uDiam;   // saluran: r kain, g kulit muka, b kulit badan, a rambut dan benda
void main(){
  vec3 c=textureLod(uFrame,uv,1.).rgb; vec2 q=(uv-uRoi.xy)/uRoi.zw; vec4 s=vec4(0.); float w=0.; vec2 t=floor(q*256.)+.5;
  for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){
    vec2 m=(t+vec2(x,y))/256.; vec2 d=(m-q)*256.; vec3 k=textureLod(uFrame,uRoi.xy+m*uRoi.zw,1.5).rgb-c;
    float g=exp(-dot(d,d)/4.5-dot(k,k)/.012)+1e-5; s+=g*texture(uMask,m); w+=g; }
  vec4 n=s/w; if(any(lessThan(q,vec2(0.)))||any(greaterThan(q,vec2(1.)))) n=vec4(0.);
  vec4 l=texture(uPrev,uv), e=abs(n-l); float a=uAwal>.5?1.:uDiam>.5?uCampur:mix(uCampur,1.,smoothstep(.08,.45,max(e.r,e.g)));
  o=mix(l,n,a); }`;
const FS_TERANG = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uFrame,uMask; uniform float uLuar; uniform vec3 uDasar; ${LIN}
void main(){ float a=texture(uMask,uv).r; vec3 c=lin(textureLod(uFrame,uv,1.).rgb);
  // gambar atau logo di kaos yang sedang dipakai tidak ikut dihitung
  float m=uLuar>.5?1.-smoothstep(.02,.12,a):smoothstep(.72,.96,a)*mix(1.,.01,smoothstep(.45,.85,beda(c,uDasar,.45))); o=vec4(c*m,m); }`;
const FS_KABUR = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uT; uniform vec2 uD;
void main(){ vec4 s=vec4(0.); float w=0.; for(int i=-6;i<=6;i++){ float g=exp(-float(i*i)/12.); s+=g*texture(uT,uv+uD*float(i)/3.); w+=g; } o=s/w; }`;
/* Kaos dari foto kaos putih polos sungguhan (polos.webp = terang kain dan tepinya, polos.bin = jala dengan sendi lengan) dipasang ke badan orangnya.
   Foto asalnya: images.unsplash.com/photo-1521572163474-6864f9cf17ab (lisensi Unsplash, bebas dipakai untuk usaha).
   Satuan meter, sendi bahu di x +-0,15 y 1,42, sama dengan karakter di game, jadi ukuran dan letak sablon memakai angka tryon.js game.
   Keluaran: o0 = sablon (alfa sudah dikalikan), o1 = r terang kain, a tertutup kaos. */
const VS_KAOS = `#version 300 es
in vec3 p; in vec2 t; in vec2 w; out vec2 uv; out vec3 vp;
uniform mat3 uLenganL,uLenganR; uniform vec3 uX,uD,uF; uniform vec2 uBahu,uUk; uniform vec4 uSkala; uniform float uKerah;
void main(){
  vec3 a=vec3(p.x*.4,1.2+p.y*.4,p.z*.4), jl=vec3(.15,1.42,.006), jr=vec3(-.15,1.42,.006); float b=1.-w.x-w.y; vp=a;
  { float u=1.-min(1.,a.x*a.x/.0081); a.y-=uKerah*smoothstep(1.35,1.45,a.y)*u; }   // kerah turun sampai kerah kaos yang dipakai
  vec3 q=a*b+(jl+uLenganL*(a-jl))*w.x+(jr+uLenganR*(a-jr))*w.y;
  vec3 P=uX*q.x*uSkala.x+uD*(1.42-q.y)*uSkala.y+uF*q.z*uSkala.x; uv=t;
  gl_Position=vec4((uBahu+P.xy*uSkala.z/(1.+P.z/uSkala.w))/uUk*2.-1.,P.z*.8,1.); }`;
const FS_KAOS = `#version 300 es
precision highp float; in vec2 uv; in vec3 vp; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
uniform sampler2D uKain,uDesain; uniform vec4 uKotak; uniform vec3 uCetak; uniform float uCermin;
void main(){
  vec4 k=texture(uKain,uv); vec2 c=vec2(.5+asin(clamp(vp.x/.181,-1.,1.))*.1625/uCetak.x,(.16-vp.y+1.22)*uCetak.z/uCetak.x); if(uCermin>.5) c.x=1.-c.x;
  c=(c-uKotak.xy)/uKotak.zw; vec2 dx=dFdx(c),dy=dFdy(c); if(k.a<.5) discard;
  o1=vec4(k.r,0.,0.,1.); o0=uCetak.x>0.&&c.x>0.&&c.y>0.&&c.x<1.&&c.y<1.?textureGrad(uDesain,c,dx,dy):vec4(0.); }`;
const FS_AKHIR = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D uFrame,uMask,uHalus,uLebar,uLatar,uSablon,uKaos;
uniform vec3 uWarna,uDasar; uniform float uTerang,uRata,uCermin,uKuat,uTirai; uniform vec3 uUjung; uniform vec2 uUk,uBahu,uTurun,uSamping; uniform vec4 uTangan[4],uDagu; uniform float uSatuan,uBasi;
${LIN}
vec3 warnaKaos(vec2 q){ vec4 a=texture(uHalus,q); return a.rgb/max(a.a,.004); }
float hal(vec2 q){ return lum(warnaKaos(q)); }
vec4 kaos3(vec2 q){ vec2 d=1./vec2(textureSize(uKaos,0)); vec4 s=vec4(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec4 k=texture(uKaos,q+vec2(x,y)*d); s+=vec4(k.rgb*k.a,k.a)/9.; } return s; }
float dekat(vec2 p,vec4 g){ vec2 a=g.xy,b=g.zw-g.xy; float h=clamp(dot(p-a,b)/max(dot(b,b),1.),0.,1.); return length(p-a-b*h)/uSatuan; }
void main(){
  vec2 q=vec2(uCermin>.5?1.-uv.x:uv.x,1.-uv.y); vec3 v=texture(uFrame,q).rgb, c=lin(v);
  vec4 kelas=texture(uMask,q); float m=kelas.r; vec4 w=texture(uLebar,q), lt=texture(uLatar,q); vec3 F=warnaKaos(q), Bg=lt.rgb/max(lt.a,.004);
  // tepi: pisahkan warna kaos asli dari latar (atau kulit) di belakangnya, supaya tidak ada garis sisa warna lama
  float tepi=smoothstep(.01,.06,m)*(1.-smoothstep(.93,.99,m)); vec3 fb=F-Bg; float jauh=dot(fb,fb);
  float al=clamp(dot(c-Bg,fb)/max(jauh,1e-4),0.,1.), pas=smoothstep(.002,.02,jauh)*step(.02,lt.a)*step(.02,texture(uHalus,q).a);
  float am=smoothstep(.2,.6,m); am=mix(am,min(mix(al,1.,smoothstep(.55,.85,m)),smoothstep(.02,.3,m)),tepi*pas);
  // ujung bawah kaos (uUjung dicari di ukurUjung): di sekitar garis itu yang ikut hanya yang warnanya sama dengan kaos
  float t=dot(q*uUk-uBahu,uTurun), s0=dot(q*uUk-uBahu,uSamping), s1=clamp(s0,-.55,.55);
  if(uUjung.x>0.){ float d=t-uUjung.x-s1*uUjung.y-s1*s1*uUjung.z, ikut=1.-smoothstep(.3,.6,beda(lin(textureLod(uFrame,q,2.5).rgb),uDasar,.55));
    am*=mix(ikut,1.,1.-smoothstep(-.012,-.002,d))*(1.-smoothstep(-.008,.008,d)); }
  // yang jauh di samping badan bukan kaosnya (kursi, orang lain)
  float sx=abs(s0); am*=1.-smoothstep(0.,.15,sx-mix(1.45,.82,smoothstep(.45,.7,t)));
  // letak kain sudah lama (uBasi): di luar kaos game, warnanya yang menentukan itu kaosnya atau bukan
  vec3 cs=lin(textureLod(uFrame,q,1.5).rgb); float mirip=1.-smoothstep(.45,.85,beda(cs,uDasar,.25)), sama=1.-smoothstep(.3,.6,beda(cs,uDasar,.5));
  // kaos game di atasnya, kecuali di belakang kepala, tangan, dan benda yang dipegang
  vec2 pq=q*uUk; vec4 k3=kaos3(q); float kt=k3.a, lengan=0.,pegang=0.; for(int i=0;i<4;i++){ float r=i<2?.2:.36, j=dekat(pq,uTangan[i]); lengan=max(lengan,1.-smoothstep(r*.8,r,j)); if(i>1) pegang=max(pegang,1.-smoothstep(.64,.8,j)); }
  // muka menutupi kerah hanya sampai dagu; lehernya masuk ke dalam kerah
  float muka=smoothstep(.35,.7,kelas.g)*(1.-smoothstep(uDagu.w-.08,uDagu.w+.08,dot(pq-uDagu.xy,vec2(uDagu.z,sqrt(max(0.,1.-uDagu.z*uDagu.z))))/uSatuan));
  float depan=max(max(muka,max(smoothstep(.55,.8,kelas.a),smoothstep(.15,.35,kelas.a)*pegang)),   // lambang di kaos lama juga terbaca sebagai benda, jadi benda hanya dihitung di dekat tangan
    lengan*smoothstep(.35,.7,kelas.b)); kt*=1.-depan*(1.-uBasi*mirip);
  float isi=0.,pakai=0.,orang=0.,sekitar=0.; if(w.a+k3.a+m>.002) for(int i=0;i<18;i++){ float j=float(i)*1.0472+float(i/6)*.35; vec2 z=q+vec2(cos(j),sin(j))*(i<6?.045:i<12?.085:.17)*uSatuan/uUk;
    float ka=texture(uKaos,z).a/12.; if(i>11){ sekitar+=ka*2.; continue; } vec4 y=texture(uMask,z); isi+=ka; pakai+=y.r/12.; orang+=min(1.,y.r+y.b)/12.; }
  float dekatKaos=max(smoothstep(.25,.6,w.a),smoothstep(.02,.2,max(isi,sekitar)))*(1.-smoothstep(.85,1.05,sx))*(1.-smoothstep(.9,1.,t)); am=max(am*mix(1.,max(mirip,smoothstep(.1,.5,isi)),uBasi),sama*dekatKaos*uBasi);
  kt*=mix(smoothstep(.27,.36,orang),1.,uBasi);   // bentuk bahu dan pinggangnya tetap punya orangnya
  // di tengah: lipatan dan jahitan dari foto kaos. Ke arah tepi, kalau kaos yang dipakai lebih lebar, menyatu dengan lipatan kaos itu tanpa garis
  float foto=kt*mix(1.,smoothstep(.5,1.,isi),smoothstep(.55,.95,pakai));
  am=max(am,kt)*uKuat; kt*=uKuat; foto*=uKuat; if(uTirai<1.) am*=1.-smoothstep(uTirai*2.2-.25,uTirai*2.2,t+.35);
  vec3 belakang=mix(c,Bg,tepi*pas*smoothstep(.05,.35,am)*step(am,.995));
  // bayangan kaos di lengan dan celana
  vec2 bawah=normalize(uTurun)*uSatuan/uUk; float jatuh=0.; for(int i=1;i<=3;i++) jatuh+=texture(uKaos,q-bawah*float(i)*.028).a/3.; belakang*=1.-.42*jatuh*uKuat*(1.-max(muka,lengan))*smoothstep(.02,.1,t)*smoothstep(.3,.5,orang);
  float L=lum(c),e=.007,S=lum(F),B=lum(w.rgb)/max(w.a,.004);
  float polos=1.-smoothstep(.45,.85,beda(c,uDasar,.45));
  float serat=mix(1.,clamp((L+.02)/(S+.02),.75,1.25),polos), lipat=clamp((S+e)/(B+e),.5,1.5), luas=clamp((B+e)/(uRata+e),.45,1.7);
  float gelap=1.-smoothstep(.02,.25,lum(uWarna)), bentuk=mix(mix(mix(.84,.86,gelap),1.,smoothstep(.45,.97,w.a)),1.,foto);
  // terang kain: dari lipatan asli kalau di situ ada kaos orangnya, dari kaos game kalau tidak ada
  float percaya=smoothstep(.6,.97,w.a)*smoothstep(.3,.9,m), sk=k3.r/max(k3.a,.01), model=mix(1.,pow(sk*sk/.92,mix(1.,2.8,gelap)),foto); percaya*=mix(1.,.2,foto);
  luas=mix(1.,luas,smoothstep(.02,.3,w.a)); serat=mix(1.,serat,percaya); lipat=mix(1.,lipat,percaya);
  float jelas=mix(mix(.4,1.,smoothstep(.02,.15,uRata)),1.,gelap);   // kaos gelap jadi terang: bintik kamera jangan ikut dibesarkan
  float bayang=pow(serat,.75*jelas)*pow(lipat,1.3*jelas)*pow(luas,.75*jelas)*bentuk*mix(model,mix(1.,model,.4),percaya);
  vec3 rona=lin(textureLod(uFrame,vec2(.5),12.).rgb); rona=mix(vec3(1.),rona/max(lum(rona),.02),.3);   // warna lampu ruangan
  vec3 kain=uWarna*mix(1.,.72,gelap)*rona*uTerang*bayang; kain+=gelap*uTerang*.012*smoothstep(.95,1.6,lipat*luas*model); kain=mix(kain,1.-exp(-kain*1.35),1.-gelap);
  // sablon ikut bergeser sedikit mengikuti lipatan
  vec2 px=max(uUk.x,uUk.y)/uUk/140.; vec2 g=vec2(hal(q+vec2(px.x,0.))-hal(q-vec2(px.x,0.)),hal(q+vec2(0.,px.y))-hal(q-vec2(0.,px.y)))/(B+.03);
  g*=(1.-smoothstep(.35,.8,length(g)))*percaya; vec4 s=texture(uSablon,q-clamp(g,-.4,.4)*px*1.2)*smoothstep(0.,.8,kt);
  if(s.a>.003){ vec3 tinta=lin(s.rgb/s.a)*mix(vec3(1.),rona,.6)*uTerang*pow(serat,.4)*pow(lipat,.8)*pow(luas,.7)*mix(1.,model,.5)*.97; kain=mix(kain,tinta,s.a); }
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
            gl.bindAttribLocation(p, 0, 'p'); gl.bindAttribLocation(p, 1, 't'); gl.bindAttribLocation(p, 3, 'w');
            gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
            const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
            return { p, u };
        };
        this.prog = { mask: buat(VS, FS_MASK), terang: buat(VS, FS_TERANG), kabur: buat(VS, FS_KABUR), kaos: buat(VS_KAOS, FS_KAOS), akhir: buat(VS, FS_AKHIR) };
        this.kotak = gl.createVertexArray(); gl.bindVertexArray(this.kotak);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.bindVertexArray(null);
        gl.disable(gl.DEPTH_TEST); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        this.tFrame = this.tekstur(gl.LINEAR_MIPMAP_LINEAR); this.tMask = this.tekstur(); this.tKain = this.tekstur(gl.LINEAR_MIPMAP_LINEAR); this.tDesain = this.tekstur(gl.LINEAR_MIPMAP_LINEAR);
        const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameteri(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 4);
        this.kecil = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }); this.kctx = this.kecil.getContext('2d', { willReadFrequently: true });
        this.sedang = document.createElement('canvas'); this.sctx = this.sedang.getContext('2d', { alpha: false }); this.sctx.imageSmoothingQuality = 'medium';
        this.mini = document.createElement('canvas'); this.mctx = this.mini.getContext('2d', { willReadFrequently: true });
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
    /* Jala kaos: 12 byte per titik (posisi, bobot lengan kiri/kanan, uv), lalu segitiga. */
    pasangKaos({ bin, kain }) {
        const gl = this.gl, [n, k] = new Uint32Array(bin, 0, 2);
        this.vkaos = gl.createVertexArray(); gl.bindVertexArray(this.vkaos);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(bin, 8, n * 12), gl.STATIC_DRAW);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(bin, 8 + n * 12, k * 6), gl.STATIC_DRAW); this.nkaos = k * 3;
        for (const [l, b, t, o] of [[0, 3, gl.SHORT, 0], [3, 2, gl.UNSIGNED_BYTE, 6], [1, 2, gl.UNSIGNED_SHORT, 8]]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, b, t, true, 12, o); }
        gl.bindVertexArray(null); gl.bindTexture(gl.TEXTURE_2D, this.tKain); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, kain); gl.generateMipmap(gl.TEXTURE_2D);
    }
    layarKaos(w, h) {
        const gl = this.gl, l = this.layar(w, h); l.t2 = this.tekstur(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, l.w, l.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, l.t2, 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
        l.z = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, l.z); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, l.w, l.h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, l.z);
        return l;
    }
    bersih() { this.halus = {}; this.diam = this.kainDiam = this.giliran = 0; this.masa = (this.masa || 0) + 1; this.kain = this.abu = this.pas = null; this.kerah = undefined; this.acuan = null; this.roi = null; this.awal = true; this.ada = 0; this.badan = null; this.kosong = 0; }
    ukur(w, h) {
        if (this.W === w && this.H === h) return;
        const gl = this.gl;
        Object.values(this.l || {}).forEach(x => { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); if (x.z) { gl.deleteTexture(x.t2); gl.deleteRenderbuffer(x.z); } });
        this.W = w; this.H = h; this.canvas.width = w; this.canvas.height = h; const k = 720 / Math.max(w, h);
        const L = (s, x) => this.layar(w * s, h * s, x), a = Math.min(1, k * .9), b = Math.min(1, k * .4), c = Math.min(1, k * .16);
        this.l = { m0: L(a), m1: L(a), h0: L(b, 1), h1: L(b, 1), l0: L(b, 1), l1: L(b, 1), b0: L(c, 1), b1: L(c, 1), s: this.layarKaos(w * Math.min(1, 1100 / Math.max(w, h)), h * Math.min(1, 1100 / Math.max(w, h))) };
        const q = 128 / Math.max(w, h); for (const c of [this.sedang, this.mini]) { c.width = Math.round(w * q / 4) * 4; c.height = Math.round(h * q / 4) * 4; } this.sctx.imageSmoothingQuality = 'medium';
        this.bersih();
    }
    /* gambar = HTMLImageElement desain transparan. Posisi di kanvas desain (1200x1714) dipakai apa adanya, seperti di game. */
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
        this.desain = { kotak: [(x0 - 4) / w, (y0 - 4) / w, p.width / w, p.height / w], cetak: Math.min(.23, .33 * w / h) };   // kotak: satuan lebar kanvas; cetak: lebar kanvas di kaos (meter), TRY_W dan TRY_MAXH di tryon.js game
    }
    k(tau) { return 1 - Math.exp(-this.dt / tau); }   // seberapa cepat nilai lama ditinggalkan, sama di HP cepat dan lambat
    // orangnya diam: rata-rata berjalan yang makin lama makin tetap; bergerak: penghalus biasa
    f(nama, v, dt, min = 1.4, beta = .02) { const h = this.halus[nama] ||= new Halus(min, beta); if (this.diam < 3 || h.x === null) return h.isi(v, dt); h.d = 0; return h.x += (v - h.x) / this.diam; }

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
        // arah di bidang gambar diambil dari titik di gambar (lebih teliti); model 3D hanya untuk panjang dan kedalaman
        const arah = (v, g) => { const a = Math.hypot(v[0], v[1]), b = Math.hypot(...g); return b > 1 ? [g[0] / b * a, g[1] / b * a, v[2]] : v; };
        X = arah(X, p2); if (yakin > .1) D = arah(D, d2);
        const kx = X[0] * X[0] + X[1] * X[1], kd = (D[0] * D[0] + D[1] * D[1]) * yakin;
        let skala = (p2[0] * X[0] + p2[1] * X[1] + (d2[0] * D[0] + d2[1] * D[1]) * yakin) / (kx + kd + 1e-6);
        X = X.map((v, i) => this.f('x' + i, i === 2 ? v * .9 : v, dt, i === 2 ? .3 : .5, i === 2 ? .8 : 1.2));
        // arah turun: dari pinggul kalau terlihat, kalau tidak tegak lurus garis bahu
        const lx = Math.hypot(...X), nx = X.map(v => v / lx), dn = Math.hypot(...D) || 1; D = D.map(v => v / dn);
        const tegak = [-nx[1] * nx[0], 1 - nx[1] * nx[1], -nx[1] * nx[2]]; D = D.map((v, i) => v * yakin + tegak[i] * (1 - yakin));
        const pr = D[0] * nx[0] + D[1] * nx[1] + D[2] * nx[2]; D = D.map((v, i) => this.f('d' + i, v - pr * nx[i], dt, i === 2 ? .35 : .8, 1)); const ld = Math.hypot(...D); D = D.map(v => v / ld);
        const F = [D[1] * nx[2] - D[2] * nx[1], D[2] * nx[0] - D[0] * nx[2], D[0] * nx[1] - D[1] * nx[0]];   // ke depan dada (z negatif = ke kamera)
        skala = this.f('s', skala, dt, .2, .002);
        // lengan atas: arah bahu ke siku di ruang badan; kalau sikunya tidak terlihat, lengannya menggantung seperti di game
        const lengan = [[11, 13, .4238], [12, 14, -.4238]].map(([a, z, rx]) => {
            const v = w(z).map((q, i) => q - w(a)[i]), dot = q => v[0] * q[0] + v[1] * q[1] + v[2] * q[2], pj = Math.hypot(...v) || 1, y = Math.min(1, Math.max(0, (lm[z].visibility ?? 1) * 1.6 - .5)), diam = [rx, -.9076, .1978];
            let q = [dot(nx) / pj, -dot(D) / pj, dot(F) / pj].map((k, i) => this.f('n' + a + i, k * y + diam[i] * (1 - y), dt, .8, 1)); const pq = Math.hypot(...q); q = q.map(k => k / pq);
            return putar(diam, q);
        });
        this.badan = { lengan, siku: [...px(13), ...px(14)], lihat: [13, 14].map(i => (lm[i].visibility ?? 1) > .6), tangan: [[13, 15], [14, 16], [15, 19], [16, 20]].map(([a, z], i) => {   // lengan bawah mulai sepertiga di bawah siku, lalu telapak tangan
                if (Math.min(lm[a].visibility ?? 1, lm[z].visibility ?? 1) < .4) return [-1e5, -1e5, -1e5, -1e5];
                const p = px(a), q = px(z), k = i < 2 ? .35 : 0; return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, ...q];
            }), dagu: (() => { const h = px(0), m = t(px(9), px(10)), v = [m[0] - h[0], m[1] - h[1]], n = Math.hypot(...v) || 1; return [...h, this.f('dg', v[0] / n, dt), this.f('dp', n * 2.6 / (lx * skala), dt)]; })(),
            b: [this.f('bx', bahu[0], dt, .3, .8 / this.W), this.f('by', bahu[1], dt, .3, .8 / this.W)], X: nx, D, F, lebar: this.f('l', lx, dt, .25, .1), skala, torso: this.f('t', Math.min(.62, Math.max(.4, dn)), dt, .3, .1), yakin: this.f('y', yakin, dt, 1, 0) };
        // kotak pandang untuk model baju: kepala sampai paha, dihaluskan supaya masknya tenang
        const sisi = Math.min(Math.max(W, H), Math.max(1.0 * skala, 40)), cx = bahu[0] + D[0] * .2 * skala, cy = bahu[1] + D[1] * .2 * skala;
        const r = [cx - sisi / 2, cy - sisi / 2, sisi]; this.roi = this.roi ? this.roi.map((v, i) => v + (r[i] - v) * (this.diam < 3 ? this.k(.1) : 1 / this.diam)) : r;
    }
    /* Terang kulit (perkiraan cahaya ruangan), terang kaos, dan warna dasar kaos yang sedang dipakai (nilai tengah, jadi logo tidak ikut).
       Dibaca dari gambar 256x256 yang sama dengan masukan model. */
    ukurCahaya(kain, kulit, d, r, b) {
        const lin = v => Math.pow(v / 255, 2.2), hist = [0, 1, 2].map(() => new Uint32Array(256)); let n = 0, ks = 0, kn = 0;
        const batas = b ? (b.b[1] + b.D[1] * b.torso * .8 * b.skala - r[1]) / r[2] * 256 : 256;
        for (let i = 0; i < 65536; i += 5) {
            const o = i * 4;
            if (kain[i] > .8 && (i >> 8) < batas) { for (let z = 0; z < 3; z++) hist[z][d[o + z]]++; n++; }
            if (kulit[i] > .8) { ks += .2126 * lin(d[o]) + .7152 * lin(d[o + 1]) + .0722 * lin(d[o + 2]); kn++; }
        }
        const h = (k, v, t = .26) => this[k] = this[k] === undefined ? v : this[k] + (v - this[k]) * this.k(t);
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
        // kerah kaos yang dipakai: dari garis bahu, tempat kain mulai terus-menerus (satuan lebar bahu, negatif = di atas bahu)
        if (b) for (let y = -.4, urut = 0; y < .5; y += .02) {
            const p = (b.b[0] + b.D[0] * y * b.lebar * b.skala - r[0]) / r[2] * 256 | 0, q = (b.b[1] + b.D[1] * y * b.lebar * b.skala - r[1]) / r[2] * 256 | 0;
            urut = p > 0 && q > 0 && p < 255 && q < 256 && kain[q * 256 + p] > .5 ? urut + 1 : 0; if (urut === 4) { const o = (Math.round(q - b.D[1] * 9) * 256 + Math.round(p - b.D[0] * 9)); if (kulit[o] < .5) h('kerah', y - .06, 1); break; }   // tertutup dagu: letak kerahnya tidak diketahui
        }
        this.dada = dada; this.kosong = b && !(dada > .15) ? this.kosong + 1 : 0;
        if (b && b.yakin > .3) this.ukurUjung(d, kain, lin, r, b);
    }
    /* Ujung bawah kaos: baris badan (0 = bahu, 1 = pinggul) tempat warnanya paling berubah. Tanpa perubahan jelas dipakai 1,08. */
    ukurUjung(d, kain, lin, r, b) {
        const baris = [], T0 = .7, DT = .02, N = 36;
        for (let k = 0; k < N; k++) {
            const y = (T0 + k * DT) * b.torso, c = [0, 0, 0]; let n = 0;
            for (let j = -6; j <= 6; j++) {
                const x = j / 6 * b.lebar * .3, px = Math.round((b.b[0] + (b.X[0] * x + b.D[0] * y) * b.skala - r[0]) / r[2] * 256), py = Math.round((b.b[1] + (b.X[1] * x + b.D[1] * y) * b.skala - r[1]) / r[2] * 256), i = py * 256 + px;
                if (px < 0 || py < 0 || px > 255 || py > 255 || kain[i] < .6) continue;
                for (let z = 0; z < 3; z++) c[z] += Math.log(lin(d[i * 4 + z]) + .008); n++;
            }
            baris.push(n > 3 ? c.map(v => v / n) : null);
        }
        // lebar kaos yang dipakai di bawah ketiak dibanding kaos di foto (0,85 lebar bahu): kaos di foto dilebarkan sampai menutupnya
        const lebar = []; for (let k = 0; k < 9; k++) {
            const y = (.5 + k * .04) * b.torso, sisi = a => { for (let x = .1; x < .8; x += .02) { const X = a * x * b.lebar, p = Math.round((b.b[0] + (b.X[0] * X + b.D[0] * y) * b.skala - r[0]) / r[2] * 256), q = Math.round((b.b[1] + (b.X[1] * X + b.D[1] * y) * b.skala - r[1]) / r[2] * 256); if (p < 0 || q < 0 || p > 255 || q > 255) return NaN; if (kain[q * 256 + p] < .5) return x; } return NaN; }, w = sisi(1) + sisi(-1);
            if (w > .5) lebar.push(w / .85);
        }
        if (lebar.length > 3) { const v = Math.min(1.45, Math.max(1, lebar.sort((a, b) => a - b)[lebar.length >> 1] * 1.03)); this.pas = this.pas ? this.pas + (v - this.pas) * this.k(1.2) : v; }
        const rata = (a, z) => { const x = baris.slice(a, z).filter(Boolean); return x.length > 2 ? [0, 1, 2].map(i => x.reduce((q, v) => q + v[i], 0) / x.length) : null; };
        let di = 1.08, besar = .22;
        for (let k = 5; k < N - 5; k++) { const p = rata(k - 5, k), q = rata(k, k + 5); if (!p || !q) continue; const g = Math.hypot(...p.map((v, i) => v - q[i])); if (g > besar) { besar = g; di = T0 + k * DT; } }
        // lengkung ujungnya: cari perubahan yang sama per kolom di dekat baris itu, lalu cocokkan garis t = di + e + f s + h s2
        const [tx, ty, sx, sy] = this.sumbu(b), A = [[.25, 0, 0], [0, .04, 0], [0, 0, .012]], B = [0, 0, 0]; di -= .01;
        this.jelas = besar > .35; if (besar > .22) for (let j = -5; j <= 5; j++) {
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
        Object.entries(u).forEach(([k, v]) => { if (p.u[k]) !Array.isArray(v) ? gl.uniform1f(p.u[k], v) : v.length === 9 ? gl.uniformMatrix3fv(p.u[k], false, v) : v.length === 16 ? gl.uniform4fv(p.u[k], v) : gl[`uniform${v.length}f`](p.u[k], ...v); });
    }
    segi() { this.gl.bindVertexArray(this.kotak); this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4); }

    /* Satu gambar kamera: baca pose dan kain, lalu gambar hasilnya. Hasilnya selalu dari gambar yang sama, jadi kaos tidak tertinggal gerakan. */
    proses(video, m, waktu) {
        const gl = this.gl, w = video.videoWidth, h = video.videoHeight; if (!w) return;
        this.ukur(w, h); const dt = this.dt = Math.min(1, Math.max(.008, (waktu - (this.lalu || waktu - 33)) / 1000)); this.lalu = waktu;
        // satu gambar dibekukan dulu: di HP lambat videonya sudah maju sebelum kedua model selesai
        const g = this.beku; if (g.width !== w || g.height !== h) { g.width = w; g.height = h; } this.bctx.drawImage(video, 0, 0);
        if (!this.vkaos && m.kaos) this.pasangKaos(m.kaos);
        this.ukurDiam(g);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tFrame); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, g); gl.generateMipmap(gl.TEXTURE_2D);
        const t0 = performance.now(), ms = this.ms ||= { pose: 0, kain: 0, gambar: 0 }, catat = (k, t) => { const n = performance.now(); ms[k] = ms[k] ? ms[k] * .8 + (n - t) * .2 : n - t; return n; };
        // orangnya diam: setelah rata-rata 10 gambar, kaosnya dikunci dan kedua model istirahat
        if (this.diam > 10 && this.kainDiam > 2 && this.badan && this.ada === 1) { this.gambar(); catat('gambar', t0); return; }
        if (m.kain.galat) throw m.kain.galat;
        this.baca(m.pose.detectForVideo(g, waktu), dt); const t1 = catat('pose', t0);
        // kain dicari di utas lain; kalau tidak bisa, di sini saja tetapi tidak di setiap gambar supaya gerakannya tetap lancar
        if (!m.kain.sibuk && (m.kain.sendiri || !this.kain || ++this.giliran >= (ms.kain > 90 ? 3 : 1))) {
            const r = this.roi || [0, 0, Math.max(w, h)], masa = this.masa, badan = this.badan; this.giliran = 0;
            this.kctx.fillStyle = '#777'; this.kctx.fillRect(0, 0, 256, 256); this.kctx.drawImage(g, r[0], r[1], r[2], r[2], 0, 0, 256, 256);
            const d = this.kctx.getImageData(0, 0, 256, 256);
            m.kain.minta(d, waktu, (b, lama) => { ms.kain = ms.kain ? ms.kain * .8 + lama * .2 : lama; if (masa === this.masa) this.terimaKain(b, d.data, r, badan, waktu); });
        }
        const t2 = performance.now(); this.gambar(); catat('gambar', t2);
    }
    /* Hasil model kain untuk gambar pada waktu itu: r = kotak yang dipotong, badan = letak badan saat itu. */
    terimaKain(b, d, r, badan, waktu) {
        const gl = this.gl, dt = this.dt; this.dt = this.kain ? Math.min(1, Math.max(.008, (waktu - this.kain.waktu) / 1000)) : .3;
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tMask); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, b);
        this.kain = { r, badan, waktu, b }; this.kainDiam++;
        const kain = this.fk ||= new Float32Array(65536), kulit = this.fm ||= new Float32Array(65536); for (let i = 0; i < 65536; i++) { kain[i] = b[i * 4] / 255; kulit[i] = b[i * 4 + 1] / 255; }
        this.ukurCahaya(kain, kulit, d, r, badan); this.dt = dt;
    }
    // 0..1: seberapa jauh badannya sudah pindah sejak letak kainnya dibaca (HP lambat, orangnya bergerak)
    basi() { const a = this.kain?.badan, b = this.badan; if (!a || !b || this.diam > 2) return 0; const L = b.lebar * b.skala; const siku = Math.max(...b.siku.map((v, i) => b.lihat[i >> 1] && a.lihat[i >> 1] ? Math.abs(v - a.siku[i]) : 0)); return Math.min(1, Math.max(0, (Math.max(siku, Math.hypot(b.b[0] - a.b[0], b.b[1] - a.b[1])) / L + Math.abs(L / (a.lebar * a.skala) - 1) - .06) / .14)); }
    // kotak itu pada gambar sekarang: ikut bergeser dan membesar bersama badannya
    kotakKain() {
        const { r, badan: a } = this.kain, b = this.badan; if (!a || !b || a === b) return r;
        const s = Math.min(1.25, Math.max(.8, b.lebar * b.skala / (a.lebar * a.skala))); return [b.b[0] + (r[0] - a.b[0]) * s, b.b[1] + (r[1] - a.b[1]) * s, r[2] * s];
    }
    /* Apakah gambarnya sama dengan gambar acuan? Dibandingkan per kotak 4x4 dari gambar kecil, jadi bintik kamera tidak dihitung. */
    ukurDiam(g) {
        const { width: w, height: h } = this.mini; this.sctx.drawImage(g, 0, 0, w, h); this.mctx.drawImage(this.sedang, 0, 0);
        const d = this.mctx.getImageData(0, 0, w, h).data, abu = new Float32Array(w * h), W = w >> 2, k = new Float32Array(W * (h >> 2)), a = this.acuan; let besar = 0, rata = 0;
        for (let i = 0; i < abu.length; i++) { abu[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11; k[(i / w >> 2) * W + (i % w >> 2)] += abu[i] / 16; }
        if (a) for (let i = 0; i < k.length; i++) { const e = Math.abs(k[i] - a[i]); if (e > besar) besar = e; rata += e / k.length; }
        if (a && besar < 9 && rata < 1.6) this.diam++; else { this.diam = this.kainDiam = 0; this.acuan = k; }
        this.ikutGerak(abu, w, h); this.abu = abu;
    }
    /* Geser badan yang tersimpan sejauh gerakan di gambarnya, sebelum titik dari model meluruskannya. */
    ikutGerak(B, w, h) {
        const A = this.abu, { bx, by, s } = this.halus, k = this.kain; if (!A || !k || !bx || this.diam > 2) return;
        const r = this.kotakKain(), q = this.W / w, berat = new Float32Array(w * h);
        for (let y = 0; y < h; y++) { const v = ((y + .5) * q - r[1]) / r[2] * 256 | 0; if (v < 3 || v > 252) continue; for (let x = 0; x < w; x++) { const u = ((x + .5) * q - r[0]) / r[2] * 256 | 0; if (u < 3 || u > 252) continue; const i = v * 256 + u << 2; berat[y * w + x] = Math.min(1, (Math.max(k.b[i], k.b[i - 12], k.b[i + 12], k.b[i - 3072], k.b[i + 3072]) + k.b[i + 1] * .3) / 255); } }
        const u = gerakBadan(A, B, berat, w, h); this.gerak = u; if (!u) return;
        bx.x = this.W / 2 + (bx.x - this.W / 2) * u[2] + u[0] * this.W; by.x = this.H / 2 + (by.x - this.H / 2) * u[2] + u[1] * this.W; s.x *= u[2];
    }
    gambar() {
        const gl = this.gl, { W, H, l, badan: b } = this, r = this.kain ? this.kotakKain() : [0, 0, W, H];
        gl.disable(gl.BLEND);
        this.lukis(this.prog.mask, l.m1, { uFrame: this.tFrame, uMask: this.tMask, uPrev: l.m0.t }, { uRoi: [r[0] / W, r[1] / H, r[2] / W, r[2] / H], uAwal: this.awal ? 1 : 0, uDiam: this.diam > 2 ? 1 : 0, uCampur: this.diam > 2 ? 1 / this.diam : this.k(.055) }); this.segi(); this.awal = !this.kain;
        [l.m0, l.m1] = [l.m1, l.m0];
        const badanPx = b ? b.lebar * b.skala : W * .3, blur = (a, z, sig) => { for (const [s, t, d] of [[a, z, [sig / W, 0]], [z, a, [0, sig / H]]]) { this.lukis(this.prog.kabur, t, { uT: s.t }, { uD: d }); this.segi(); } };
        for (const [a, z, sig, luar] of [[l.h0, l.h1, badanPx * .022, 0], [l.l0, l.l1, badanPx * .03, 1], [l.b0, l.b1, badanPx * .13, 0]]) {
            this.lukis(this.prog.terang, a, { uFrame: this.tFrame, uMask: l.m0.t }, { uLuar: luar, uDasar: this.dasar || [.2, .2, .2] }); this.segi(); blur(a, z, sig);
        }
        this.gambarKaos(b);
        const sb = b ? this.sumbu(b) : [0, 0, 0, 0];
        this.lukis(this.prog.akhir, null, { uFrame: this.tFrame, uMask: l.m0.t, uHalus: l.h0.t, uLebar: l.b0.t, uLatar: l.l0.t, uSablon: l.s.t, uKaos: l.s.t2 }, {
            'uTangan[0]': b ? b.tangan.flat() : new Array(16).fill(-1e5), uSatuan: b ? b.lebar * b.skala : 1, uBasi: this.basi(), uDagu: b ? b.dagu : [0, 0, 0, 0],
            uWarna: this.warna, uDasar: this.dasar || [.2, .2, .2], uTerang: Math.max(this.cahaya ?? .85, this.warna[1] > .4 ? .74 : 0), uRata: this.rata ?? .2, uCermin: this.cermin ? 1 : 0, uKuat: b && this.kain ? this.ada : 0, uTirai: this.tirai ?? 1,
            uUk: [W, H], uBahu: b ? b.b : [0, 0], uTurun: sb.slice(0, 2), uSamping: sb.slice(2), uUjung: b && b.yakin > .3 && this.ujung || [0, 0, 0]
        }); this.segi();
    }
    /* Kaos game dipasang ke badan: lebarnya ikut bahu, tingginya ikut badan, lengannya ikut lengan. */
    gambarKaos(b) {
        const gl = this.gl, { W, H, l } = this, d = this.desain;
        gl.bindFramebuffer(gl.FRAMEBUFFER, l.s.f); gl.viewport(0, 0, l.s.w, l.s.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        if (!b || !this.vkaos) return;
        const pas = this.pas || 1.18, sx = b.lebar / .3 * pas, turun = Math.max(.2, b.D[0] ** 2 + b.D[1] ** 2), ujung = b.yakin > .3 && this.jelas ? (this.ujung[0] + .03) * b.torso * turun / .387 : 0,   // minimal sepanjang kaos yang dipakai
            sy = Math.min(1.35 * sx, Math.max(.85 * sx, ujung, b.torso / .4416 * b.yakin + sx * (1 - b.yakin))), jarak = Math.max(1.2, .78 * Math.max(W, H) / b.skala);
        this.lukis(this.prog.kaos, l.s, { uKain: this.tKain, uDesain: this.tDesain }, {
            uLenganL: b.lengan[0], uLenganR: b.lengan[1], uX: b.X, uD: b.D, uF: b.F, uBahu: b.b, uUk: [W, H], uSkala: [sx, sy, b.skala, jarak],
            uKerah: Math.min(.06, Math.max(-.015, ((this.kerah ?? -.2) * b.lebar / sy + .0607))), uKotak: d ? d.kotak : [0, 0, 1, 1], uCetak: d ? [d.cetak / pas, 0, sy / sx] : [0, 0, 0], uCermin: this.cermin ? 1 : 0
        });
        gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
        gl.bindVertexArray(this.vkaos); gl.drawElements(gl.TRIANGLES, this.nkaos, gl.UNSIGNED_SHORT, 0);
        gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    }
}
