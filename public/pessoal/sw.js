/*
  Service worker do painel (e do Sistema de Pessoal): só para o sistema abrir como aplicação no telemóvel
  (ecrã inteiro, com ícone). Não guarda nada: todos os pedidos vão à rede, como no navegador.
*/
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
