import { useEffect, useMemo, useState } from 'react'
import { supabase, supabaseReady } from './lib/supabase'
import * as XLSX from 'xlsx'
import { BookOpen, CalendarDays, LogOut, Upload, Users, CheckCircle2, AlertTriangle, RefreshCw } from 'lucide-react'

const LABEL = {
  rektor:'Rektor: unggah MK', mku:'MKU: isi dosen MKU', bpap1:'BPAP: konfirmasi',
  kaprodi:'Kaprodi: isi dosen prodi', dekan:'Dekan: mengetahui & TTD',
  bpap2:'BPAP: ruang, hari, jam', selesai:'Terbit ke dosen'
}
const DAYS = ['Senin','Selasa','Rabu','Kamis','Jumat','Sabtu']
const ROLE_STAGE = { rektor:'rektor', mku:'mku', bpap:'bpap1', kaprodi:'kaprodi', dekan:'dekan' }
const nextStage = { rektor:'mku', mku:'bpap1', bpap1:'kaprodi', kaprodi:'dekan', dekan:'bpap2', bpap2:'selesai' }
const norm = v => String(v ?? '').trim()
const timePlus = (time, sks) => {
  if (!time) return ''
  const [h,m] = time.split(':').map(Number)
  const total = h*60+m+(Number(sks)||0)*50
  return `${String(Math.floor(total/60)%24).padStart(2,'0')}:${String(total%60).padStart(2,'0')}`
}
function parseSheet(file) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader()
    reader.onerror = reject
    reader.onload = e => {
      try {
        const wb = XLSX.read(e.target.result,{type:'array'})
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,defval:''})
        const headerIndex = rows.findIndex(r => r.some(v => norm(v).toLowerCase().includes('nama mata kuliah')))
        if (headerIndex < 0) throw new Error('Kolom "Nama Mata Kuliah" tidak ditemukan. Gunakan template program.')
        const headers = rows[headerIndex].map(v=>norm(v).toLowerCase())
        const aliases = {
          kode:['kmk','kdm','kode mk','kode'], nama:['nama mata kuliah'], kelas:['kelas','kls'],
          sks:['sks'], smt:['smt','semester'], kurikulum:['kurikulum'], prodi:['prodi'],
          jml_mhs:['perkiraan jumlah mhs','jumlah mhs'], angkatan:['angkatan'], jenis:['jenis']
        }
        const index = {}
        Object.entries(aliases).forEach(([key,alts]) => { index[key]=headers.findIndex(h=>alts.includes(h)) })
        const data = rows.slice(headerIndex+1).map(r => {
          const get = k => index[k] < 0 ? '' : norm(r[index[k]])
          if (!get('nama')) return null
          const kode=get('kode'), j=get('jenis').toLowerCase()
          return {
            kurikulum:get('kurikulum'), smt:String(parseInt(get('smt'),10)||0),
            prodi:get('prodi')||'Informatika', kode, nama_mk:get('nama'),
            kelas:get('kelas')||'A1', sks:parseInt(get('sks'),10)||0,
            jml_mhs:get('jml_mhs')===''?null:(parseInt(get('jml_mhs'),10)||null),
            angkatan:get('angkatan'),
            jenis:j==='mku'?'MKU':j==='prodi'?'Prodi':kode.toUpperCase().startsWith('MU')?'MKU':'Prodi'
          }
        }).filter(Boolean)
        if (!data.length) throw new Error('Tidak ada mata kuliah yang terbaca.')
        resolve(data)
      } catch(err) { reject(err) }
    }
    reader.readAsArrayBuffer(file)
  })
}
function Login({ onLogin }) {
  const [email,setEmail]=useState('')
  const [password,setPassword]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError('')
    const {error}=await supabase.auth.signInWithPassword({email,password})
    if(error) setError(error.message)
    setBusy(false)
  }
  return <div className="login-wrap"><form className="login-card" onSubmit={submit}>
    <div className="brand-mark"><BookOpen size={26}/></div><h1>SIM Akademik</h1>
    <p className="muted">Sistem Penyusunan Jadwal Kuliah</p>
    {error&&<div className="alert error">{error}</div>}
    <label>Email</label><input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="nama@kampus.ac.id"/>
    <label>Password</label><input type="password" value={password} onChange={e=>setPassword(e.target.value)} required/>
    <button className="primary full" disabled={busy}>{busy?'Memproses...':'Masuk'}</button>
    <small className="muted">Akun pengguna dibuat melalui Supabase Authentication.</small>
  </form></div>
}
function App() {
  const [session,setSession]=useState(null)
  const [profile,setProfile]=useState(null)
  const [loading,setLoading]=useState(true)
  const [periods,setPeriods]=useState([])
  const [periodId,setPeriodId]=useState('')
  const [rows,setRows]=useState([])
  const [lecturers,setLecturers]=useState([])
  const [rooms,setRooms]=useState([])
  const [notice,setNotice]=useState(null)
  const [busy,setBusy]=useState(false)
  const [periodName,setPeriodName]=useState('')
  const [uploadFile,setUploadFile]=useState(null)

  useEffect(()=>{
    if(!supabaseReady){setLoading(false);return}
    supabase.auth.getSession().then(({data})=>{setSession(data.session);setLoading(false)})
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,s)=>setSession(s))
    return ()=>subscription.unsubscribe()
  },[])
  useEffect(()=>{
    async function loadProfile(){
      if(!session){setProfile(null);return}
      const {data,error}=await supabase.from('profiles').select('*').eq('id',session.user.id).single()
      if(error) setNotice({type:'error',text:'Profil pengguna belum tersedia. Pastikan data profiles sudah dibuat di Supabase.'})
      setProfile(data||null)
    }
    loadProfile()
  },[session])
  useEffect(()=>{
    if(profile) refresh()
  },[profile])
  useEffect(()=>{
    if(periodId && profile) loadSchedule()
  },[periodId,profile])
  async function refresh(){
    const [p,d,r]=await Promise.all([
      supabase.from('periode').select('*').order('id',{ascending:false}),
      supabase.from('dosen').select('*').order('nama'),
      supabase.from('ruang').select('*').order('nama')
    ])
    if(p.error||d.error||r.error){setNotice({type:'error',text:(p.error||d.error||r.error).message});return}
    setPeriods(p.data||[]);setLecturers(d.data||[]);setRooms(r.data||[])
    const available=(p.data||[]).filter(x=>profile.role!=='dosen'||x.tahap==='selesai')
    if(!periodId && available.length) setPeriodId(String(available[0].id))
    else if(periodId && !available.some(x=>String(x.id)===String(periodId))) setPeriodId(available[0]?String(available[0].id):'')
  }
  async function loadSchedule(){
    let q=supabase.from('jadwal').select('*, dosen(nama), ruang(nama)').eq('periode_id',Number(periodId))
    if(profile.role==='dosen') q=q.eq('dosen_id',profile.dosen_id)
    q=q.order('smt').order('kode')
    const {data,error}=await q
    if(error) setNotice({type:'error',text:error.message})
    else setRows(data||[])
  }
  const period=periods.find(p=>String(p.id)===String(periodId))
  const role=profile?.role
  const myStage = period && (ROLE_STAGE[role] === period.tahap || (role === 'bpap' && period.tahap === 'bpap2'))
  const editLecturers = myStage && ['mku','kaprodi'].includes(role)
  const editSchedule = myStage && role === 'bpap' && period.tahap === 'bpap2'
  const allowedType=role==='mku'?'MKU':'Prodi'
  const visibleRows=useMemo(()=>rows, [rows])
  function flash(type,text){setNotice({type,text});window.scrollTo({top:0,behavior:'smooth'})}
  async function createPeriod(e){
    e.preventDefault(); if(!uploadFile||!periodName.trim()) return
    setBusy(true)
    try{
      const data=await parseSheet(uploadFile)
      const {data:p,error}=await supabase.from('periode').insert({nama:periodName.trim(),tahap:'rektor'}).select().single()
      if(error) throw error
      const payload=data.map(x=>({...x,periode_id:p.id}))
      const {error:insertError}=await supabase.from('jadwal').insert(payload)
      if(insertError){await supabase.from('periode').delete().eq('id',p.id);throw insertError}
      setPeriodName('');setUploadFile(null);await refresh();setPeriodId(String(p.id))
      flash('success',`${data.length} mata kuliah berhasil diunggah. Periksa, lalu kirim ke MKU.`)
    }catch(err){flash('error',err.message||'Gagal mengunggah file.')}
    setBusy(false)
  }
  async function saveLecturers(send=false){
    setBusy(true)
    const updates=rows.filter(r=>r.jenis===allowedType)
    for(const r of updates){
      const {error}=await supabase.from('jadwal').update({dosen_id:r.dosen_id||null}).eq('id',r.id).eq('periode_id',Number(periodId))
      if(error){flash('error',error.message);setBusy(false);return}
    }
    if(send){
      const missing=updates.filter(r=>!r.dosen_id)
      if(missing.length){flash('error',`Masih ada ${missing.length} mata kuliah belum ada dosen. Pilihan sudah tersimpan.`);setBusy(false);await loadSchedule();return}
      await transition(role==='mku'?'bpap1':'dekan')
    }else flash('success','Pilihan dosen tersimpan.')
    await loadSchedule();setBusy(false)
  }
  async function saveSchedule(publish=false){
    setBusy(true)
    const errors=[]
    for(const r of rows){
      const start=r.jam_mulai?.slice(0,5)||'', end=r.jam_selesai?.slice(0,5)||''
      if(start&&end&&start>=end) errors.push(`Jam salah: ${r.nama_mk}`)
      if(publish&&(!r.hari||!start||!end||!r.ruang_id)) errors.push(`Data belum lengkap: ${r.nama_mk}`)
    }
    for(let i=0;i<rows.length;i++) for(let j=i+1;j<rows.length;j++){
      const a=rows[i],b=rows[j]
      if(!a.hari||a.hari!==b.hari||!a.jam_mulai||!b.jam_mulai||!a.jam_selesai||!b.jam_selesai) continue
      if(a.jam_mulai<b.jam_selesai&&b.jam_mulai<a.jam_selesai){
        if(a.ruang_id&&String(a.ruang_id)===String(b.ruang_id)) errors.push(`Ruang bentrok (${a.hari}): ${a.nama_mk} & ${b.nama_mk}`)
        if(a.dosen_id&&String(a.dosen_id)===String(b.dosen_id)) errors.push(`Dosen bentrok (${a.hari}): ${a.nama_mk} & ${b.nama_mk}`)
      }
    }
    for(const r of rows){
      const {error}=await supabase.from('jadwal').update({hari:r.hari||null,jam_mulai:r.jam_mulai||null,jam_selesai:r.jam_selesai||null,ruang_id:r.ruang_id||null}).eq('id',r.id)
      if(error){flash('error',error.message);setBusy(false);return}
    }
    if(errors.length){flash('error',errors.slice(0,5).join(' | '));await loadSchedule();setBusy(false);return}
    if(publish) await transition('selesai')
    else flash('success','Tersimpan, tidak ada bentrok.')
    await loadSchedule();setBusy(false)
  }
  async function transition(stage){
    const {error}=await supabase.from('periode').update({tahap:stage,...(stage==='bpap2'?{dekan_ttd_oleh:profile.nama,dekan_ttd_at:new Date().toISOString()}:{})}).eq('id',Number(periodId))
    if(error) flash('error',error.message)
    else {flash('success',stage==='selesai'?'Jadwal diterbitkan ke dosen.':'Dikirim ke tahap berikutnya.');await refresh()}
  }
  async function deletePeriod(){
    if(!confirm('Hapus periode ini beserta seluruh mata kuliahnya?')) return
    const {error}=await supabase.from('periode').delete().eq('id',Number(periodId))
    if(error) flash('error',error.message)
    else {setPeriodId('');flash('success','Periode dihapus.');await refresh()}
  }
  function updateRow(id,field,value){setRows(old=>old.map(r=>r.id===id?{...r,[field]:value}:r))}
  async function logout(){await supabase.auth.signOut()}
  if(!supabaseReady) return <div className="setup"><h2>Konfigurasi Supabase belum lengkap</h2><p>Buat file <code>.env</code> berdasarkan <code>.env.example</code>, lalu isi URL project dan anon key dari Supabase.</p></div>
  if(loading) return <div className="setup">Memuat aplikasi...</div>
  if(!session) return <Login/>
  if(!profile) return <div className="setup">Memuat profil pengguna... Jika terlalu lama, periksa tabel <code>profiles</code> di Supabase.</div>
  return <div className="app-shell">
    <header className="topbar"><div className="brand"><span className="brand-icon"><BookOpen size={20}/></span><div><b>SIM Akademik</b><small>Penyusunan Jadwal Kuliah</small></div></div>
      <div className="user-area"><div><b>{profile.nama}</b><small>{role.toUpperCase()}</small></div><button className="logout" onClick={logout}><LogOut size={16}/> Keluar</button></div>
    </header>
    <main className="container">
      {notice&&<div className={`alert ${notice.type}`}><span>{notice.type==='error'?<AlertTriangle size={18}/>:<CheckCircle2 size={18}/>}</span>{notice.text}<button onClick={()=>setNotice(null)}>×</button></div>}
      <div className="page-heading"><div><p className="eyebrow">DASHBOARD</p><h1>Penyusunan Jadwal Kuliah</h1><p className="muted">Kelola proses penyusunan jadwal berdasarkan tahapan dan hak akses.</p></div><button className="outline" onClick={()=>{refresh();if(periodId)loadSchedule()}}><RefreshCw size={16}/> Muat ulang</button></div>
      {role==='rektor'&&<section className="panel"><div className="section-title"><div className="section-icon"><Upload size={18}/></div><div><h2>Unggah Daftar Mata Kuliah</h2><p>Impor data mata kuliah dari Excel (.xlsx) atau CSV.</p></div></div>
        <form className="upload-grid" onSubmit={createPeriod}><div><label>Nama Periode</label><input value={periodName} onChange={e=>setPeriodName(e.target.value)} placeholder="Ganjil 2026/2027" required/></div><div><label>File Excel / CSV</label><input type="file" accept=".xlsx,.csv" onChange={e=>setUploadFile(e.target.files?.[0]||null)} required/></div><button className="primary" disabled={busy}>{busy?'Mengunggah...':'Unggah mata kuliah'}</button></form>
        <p className="hint">Header file harus memuat kolom <b>Nama Mata Kuliah</b>. <a href="/Template_Rektor_Mata_Kuliah.xlsx" download>Unduh template Excel</a>. Kolom lain yang dikenali: Kode, Kelas, SKS, Semester, Kurikulum, Prodi, Perkiraan Jumlah Mhs, Angkatan, dan Jenis.</p></section>}
      <section className="panel"><div className="period-header"><div className="section-title"><div className="section-icon"><CalendarDays size={18}/></div><div><h2>Periode Jadwal</h2><p>Pilih periode untuk melihat atau mengelola jadwal.</p></div></div>
        <select className="period-select" value={periodId} onChange={e=>setPeriodId(e.target.value)}><option value="">-- Belum ada periode --</option>{periods.filter(p=>role!=='dosen'||p.tahap==='selesai').map(p=><option key={p.id} value={p.id}>{p.nama} — {LABEL[p.tahap]}</option>)}</select></div>
        {period&&role!=='dosen'&&<div className="workflow">{Object.entries(LABEL).map(([key,label],i)=><div key={key} className={`workflow-step ${period.tahap===key?'current':Object.keys(LABEL).indexOf(period.tahap)>i?'completed':''}`}><span>{i+1}</span><small>{label}</small></div>)}</div>}
      </section>
      {period&&<section className="panel"><div className="schedule-head"><div><p className="eyebrow">DAFTAR MATA KULIAH</p><h2>{period.nama}</h2>{period.dekan_ttd_at&&<p className="hint">Disetujui dan ditandatangani: {period.dekan_ttd_oleh} · {new Date(period.dekan_ttd_at).toLocaleString('id-ID')}</p>}</div><span className={`status ${period.tahap}`}>{LABEL[period.tahap]}</span></div>
        <div className="table-wrap"><table><thead><tr><th>SMT</th><th>Kode</th><th>Mata Kuliah</th><th>Kls</th><th>SKS</th><th>Jenis</th><th>Dosen</th><th>Hari</th><th>Jam</th><th>Ruang</th></tr></thead><tbody>
          {!visibleRows.length&&<tr><td colSpan="10" className="empty">Tidak ada data mata kuliah.</td></tr>}
          {visibleRows.map(r=><tr key={r.id}><td>{r.smt}</td><td>{r.kode}</td><td className="course-name">{r.nama_mk}</td><td>{r.kelas}</td><td>{r.sks}</td><td><span className={`tag ${r.jenis==='MKU'?'mku':'prodi'}`}>{r.jenis}</span></td>
            <td>{editLecturers&&r.jenis===allowedType?<select value={r.dosen_id||''} onChange={e=>updateRow(r.id,'dosen_id',e.target.value||null)}><option value="">-- pilih dosen --</option>{lecturers.filter(d=>d.tipe===allowedType).map(d=><option key={d.id} value={d.id}>{d.nama}</option>)}</select>:r.dosen?.nama||'-'}</td>
            {editSchedule?<><td><select value={r.hari||''} onChange={e=>updateRow(r.id,'hari',e.target.value)}><option value="">--</option>{DAYS.map(d=><option key={d}>{d}</option>)}</select></td>
              <td className="time-cell"><input type="time" value={r.jam_mulai?.slice(0,5)||''} onChange={e=>{updateRow(r.id,'jam_mulai',e.target.value);updateRow(r.id,'jam_selesai',timePlus(e.target.value,r.sks))}}/><span>–</span><input type="time" value={r.jam_selesai?.slice(0,5)||''} onChange={e=>updateRow(r.id,'jam_selesai',e.target.value)}/></td>
              <td><select value={r.ruang_id||''} onChange={e=>updateRow(r.id,'ruang_id',e.target.value||null)}><option value="">-- pilih --</option>{rooms.map(x=><option key={x.id} value={x.id}>{x.nama}</option>)}</select></td></>
            :<><td>{r.hari||'-'}</td><td>{r.jam_mulai?`${r.jam_mulai.slice(0,5)}–${r.jam_selesai?.slice(0,5)||''}`:'-'}</td><td>{r.ruang?.nama||'-'}</td></>}
          </tr>)}
        </tbody></table></div>
        <div className="actions">
          {role==='rektor'&&period.tahap==='rektor'&&<><button className="primary" disabled={busy} onClick={()=>transition('mku')}>Kirim ke MKU</button><button className="danger" onClick={deletePeriod}>Hapus periode</button></>}
          {editLecturers&&<><button className="outline" disabled={busy} onClick={()=>saveLecturers(false)}>Simpan</button><button className="primary" disabled={busy} onClick={()=>saveLecturers(true)}>{role==='mku'?'Kirim ke BPAP':'Kirim ke Dekan'}</button></>}
          {myStage&&period.tahap==='bpap1'&&<button className="primary" onClick={()=>transition('kaprodi')}>Konfirmasi & teruskan ke Kaprodi</button>}
          {myStage&&period.tahap==='dekan'&&<button className="primary" onClick={()=>transition('bpap2')}>Mengetahui & TTD, teruskan ke BPAP</button>}
          {editSchedule&&<><button className="outline" disabled={busy} onClick={()=>saveSchedule(false)}>Simpan & cek bentrok</button><button className="primary" disabled={busy} onClick={()=>saveSchedule(true)}>Terbitkan ke dosen</button></>}
          {!myStage&&role!=='dosen'&&<span className="muted">Menunggu: {LABEL[period.tahap]}</span>}
          {role==='dosen'&&<span className="muted">Jadwal yang diterbitkan dan ditugaskan kepada akun dosen ini.</span>}
        </div>
      </section>}
      {!period&&<div className="empty-state"><CalendarDays size={34}/><h3>Belum ada jadwal</h3><p>{role==='rektor'?'Unggah daftar mata kuliah untuk memulai periode jadwal.':'Belum ada periode jadwal yang tersedia untuk akun ini.'}</p></div>}
      <footer>SIM Akademik · Sistem Penyusunan Jadwal Kuliah</footer>
    </main>
  </div>
}
export default App
