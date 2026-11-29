import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api'
import { Campo, Cartao, Titulo } from '../componentes'
import { data } from '../formatar'
import { t as tx } from '../../i18n/linguas'

/*
  Presenças rápidas: o estudante lê o QR que o docente mostra na sala — aqui, com a câmara («Ler o QR com a câmara»,
  em qualquer telemóvel), ou com a câmara do próprio telemóvel, que abre esta página com o código — ou escreve o
  código de 6 algarismos; e fica presente nessa aula. A câmara só abre em HTTPS (ou no próprio computador).
*/

// o código da aula dentro do que o QR diz (a ligação «…#/presenca/123456») ou os 6 algarismos
const codigoDoQr = (texto) => (String(texto).match(/presenca\/(\d{6})/) ?? String(texto).match(/^\s*(\d{6})\s*$/))?.[1] ?? null

// a câmara a ler o QR; fecha-se ao ler, ao cancelar ou ao sair da página
function LeitorQr({ aoLer, aoFechar }) {
  const video = useRef(null)
  const [erro, setErro] = useState('')
  useEffect(() => {
    let fluxo = null
    let parar = false
    // o leitor do navegador (Chrome, Edge, Android) ou, nos outros (iPhone, Firefox), o jsQR sobre a imagem da câmara
    const nativo = 'BarcodeDetector' in window ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null
    const tela = document.createElement('canvas')
    const ler = async (v) => {
      if (nativo) return (await nativo.detect(v).catch(() => [])).map((x) => x.rawValue)
      if (!v.videoWidth) return []
      const { default: jsQR } = await import('jsqr')
      const escala = Math.min(1, 640 / v.videoWidth)
      tela.width = Math.round(v.videoWidth * escala)
      tela.height = Math.round(v.videoHeight * escala)
      const g = tela.getContext('2d', { willReadFrequently: true })
      g.drawImage(v, 0, 0, tela.width, tela.height)
      const r = jsQR(g.getImageData(0, 0, tela.width, tela.height).data, tela.width, tela.height, { inversionAttempts: 'dontInvert' })
      return r ? [r.data] : []
    }
    ;(async () => {
      try {
        fluxo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
        if (parar) return
        video.current.srcObject = fluxo
        await video.current.play()
        while (!parar) {
          const lidos = await ler(video.current)
          const c = lidos.map(codigoDoQr).find(Boolean)
          if (c) { parar = true; aoLer(c); break }
          if (lidos.length) setErro(tx('Este QR não é o de uma aula. Aponte ao QR que o docente mostra.'))
          await new Promise((r) => setTimeout(r, 250))
        }
      } catch {
        setErro(tx('Não foi possível abrir a câmara. Autorize a câmara no navegador, ou escreva o código.'))
      }
    })()
    return () => { parar = true; fluxo?.getTracks().forEach((t) => t.stop()) }
  }, [aoLer])
  return (
    <div className="text-center mb-3">
      <video ref={video} playsInline muted style={{ width: '100%', maxWidth: 360, borderRadius: 8, background: '#000' }} aria-label={tx('Imagem da câmara')} />
      {erro ? <p className="p-erro mt-2" role="alert">{erro}</p> : <p className="small text-muted mt-2">{tx('Aponte a câmara ao QR que o docente mostra no quadro.')}</p>}
      <button type="button" className="btn btn-white" onClick={aoFechar}>{tx('Cancelar')}</button>
    </div>
  )
}
const temLeitor = () => typeof window !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)
export default function MarcarPresenca() {
  const { codigo: doQr } = useParams()
  const [codigo, setCodigo] = useState(doQr ?? '')
  const [estado, setEstado] = useState(null) // { ok, texto }
  const [aEnviar, setAEnviar] = useState(false)
  const enviado = useRef(false)
  const [camara, setCamara] = useState(false)
  async function marcar(c) {
    setAEnviar(true)
    try {
      const r = await api('/presencas/codigo', { metodo: 'POST', corpo: { codigo: c } })
      setEstado({ ok: true, texto: tx('Presença marcada: {0} ({1}).', { 0: `${r.cadeira.codigo} ${r.cadeira.nome}`, 1: data(r.data) }) })
    } catch (e) {
      setEstado({ ok: false, texto: e.message })
    } finally { setAEnviar(false) }
  }
  const lerQr = useCallback((c) => { setCamara(false); setCodigo(c); marcar(c) }, [])
  // vindo do QR: marca logo (uma vez)
  useEffect(() => {
    if (doQr && !enviado.current) { enviado.current = true; marcar(doQr) }
  }, [doQr])
  return (
    <>
      <Titulo titulo={tx('Marcar presença')} />
      <Cartao>
        {estado && <p className={estado.ok ? 'alert alert-success' : 'p-erro'} role="alert"><i className={`fa ${estado.ok ? 'fa-check-circle' : 'fa-times-circle'} me-1`} />{estado.texto}</p>}
        {!estado?.ok && camara && <LeitorQr aoLer={lerQr} aoFechar={() => setCamara(false)} />}
        {!estado?.ok && !camara && (
          <div className="mb-3">
            {temLeitor()
              ? <button type="button" className="btn btn-theme btn-lg" onClick={() => { setEstado(null); setCamara(true) }}><i className="fa fa-camera me-2" />{tx('Ler o QR com a câmara')}</button>
              : <p className="small text-muted mb-0"><i className="fa fa-camera me-1" />{tx('Para ler o QR, abra a câmara do telemóvel e aponte ao QR do quadro: a presença fica marcada ao abrir a ligação. Ou escreva o código aqui em baixo.')}</p>}
          </div>
        )}
        {!estado?.ok && !camara && (
          <form className="p-formulario" onSubmit={(e) => { e.preventDefault(); marcar(codigo) }}>
            <Campo id="pr-codigo" rotulo={tx('Código da aula (está no quadro, por baixo do QR)')}>
              <input id="pr-codigo" inputMode="numeric" autoComplete="off" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))} style={{ fontSize: 28, letterSpacing: 6, maxWidth: 220 }} autoFocus />
            </Campo>
            <button type="submit" className="btn btn-theme" disabled={codigo.length !== 6 || aEnviar}>{tx('Marcar presença')}</button>
          </form>
        )}
        {estado?.ok && <Link to="/" className="btn btn-white">{tx('Voltar ao início')}</Link>}
      </Cartao>
    </>
  )
}
