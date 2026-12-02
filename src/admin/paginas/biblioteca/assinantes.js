import { useEffect, useState } from 'react'
import { api } from '../../api'

// quem assina os documentos da biblioteca (do Pessoal): o Chefe da Biblioteca e o Comandante
export function useAssinantesBiblioteca() {
  const [a, setA] = useState(null)
  useEffect(() => { api('/biblioteca/assinantes').then(setA).catch(() => setA({ chefe: { cargo: 'O Chefe da Biblioteca' }, comandante: { cargo: 'O Comandante da Escola Superior de Guerra' } })) }, [])
  return a
}

