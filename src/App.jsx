import { Navigate, Routes, Route } from 'react-router-dom'
import NavBar from './components/NavBar/NavBar'
import Footer from './components/Footer/Footer'
import GestorScroll from './components/GestorScroll/GestorScroll'
import Carregamento from './components/Carregamento/Carregamento'
import Rastreio from './components/Rastreio/Rastreio'
import Publicidade from './components/Publicidade/Publicidade'
import InqueritoPendente from './components/InqueritoPendente/InqueritoPendente'
import Home from './pages/Home/Home'
import Institucional from './pages/Institucional/Institucional'
import Noticias from './pages/Noticias/Noticias'
import NoticiaDetalhe from './pages/Noticias/NoticiaDetalhe'
import Eventos from './pages/Eventos/Eventos'
import EventoDetalhe from './pages/Eventos/EventoDetalhe'
import Artigos from './pages/Artigos/Artigos'
import ArtigoDetalhe from './pages/Artigos/ArtigoDetalhe'
import Revista from './pages/Revista/Revista'
import RevistaLeitura from './pages/Revista/RevistaLeitura'
import { RevistaAcompanhar, RevistaEnviar } from './pages/Revista/RevistaEnviar'
import Contactos from './pages/Contactos/Contactos'
import BibliotecaSite from './pages/Biblioteca/Biblioteca'
import Privacidade from './pages/Privacidade/Privacidade'
import Comandantes from './pages/Comandantes/Comandantes'
import Cursos from './pages/Cursos/Cursos'
import CursoDetalhe from './pages/Cursos/CursoDetalhe'
import NaoEncontrado from './pages/NaoEncontrado/NaoEncontrado'
import { useIdioma } from './i18n/contexto'

function App() {
  // a língua como "key": ao mudar, tudo é desenhado de novo na nova língua
  const { lingua } = useIdioma()
  return (
    <div key={lingua}>
      <GestorScroll />
      <Carregamento />
      <Rastreio />
      <NavBar/>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/Institucional" element={<Institucional />} />
        <Route path="/Noticias" element={<Noticias />} />
        <Route path="/Noticias/:slug" element={<NoticiaDetalhe />} />
        <Route path="/Eventos" element={<Eventos />} />
        <Route path="/Eventos/:id" element={<EventoDetalhe />} />
        <Route path="/Artigos" element={<Artigos />} />
        <Route path="/Artigos/:slug" element={<ArtigoDetalhe />} />
        <Route path="/Revista" element={<Revista />} />
        <Route path="/Revista/enviar" element={<RevistaEnviar />} />
        <Route path="/Revista/acompanhar" element={<RevistaAcompanhar />} />
        <Route path="/Revista/:slug" element={<RevistaLeitura />} />
        <Route path="/Cursos" element={<Cursos />} />
        <Route path="/Cursos/:id" element={<CursoDetalhe />} />
        <Route path="/Contactos" element={<Contactos />} />
        <Route path="/Biblioteca" element={<BibliotecaSite />} />
        <Route path="/Privacidade" element={<Privacidade />} />
        <Route path="/Comandantes" element={<Comandantes />} />
        <Route path="/Candidatura" element={<Navigate to="/Cursos#admissao" replace />} />
        <Route path="*" element={<NaoEncontrado />} />
      </Routes>
      <Publicidade posicao="rodape" />
      <InqueritoPendente />
       <Footer/>
    </div>
  )
}

export default App
