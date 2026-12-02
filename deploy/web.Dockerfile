# Páginas da Escola (site, portal e painel) servidas pelo Caddy, com HTTPS automático.
# Construir a partir da raiz do repositório:  docker compose -f deploy/docker-compose.portal.yml build
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# a API fica no mesmo endereço das páginas (o Caddy encaminha /api): mesmo domínio, o modo mais seguro
ARG DOMINIO
ARG ADMIN_PATH
# «teste» mostra a faixa do servidor de testes (deploy/docker-compose.teste.yml); vazio na instalação da Escola
ARG VITE_AMBIENTE=
# REVISTA=sim: o painel serve também o Sistema da Revista em /sistema-revista/ (a API dele em /sistema-revista/api)
ARG REVISTA=
RUN VITE_API_URL="https://${DOMINIO}" VITE_AMBIENTE="${VITE_AMBIENTE}" npm run build \
  # o sistema de pessoal é só da rede interna: nunca vai para o servidor público
  && rm -rf dist/pessoal \
  && if [ "$REVISTA" = sim ]; then cp -r dist/admin dist/sistema-revista; fi \
  # o painel fica num endereço reservado (ADMIN_PATH); sem ele, não é publicado
  && if echo "$ADMIN_PATH" | grep -Eq '^[a-z0-9-]{8,64}$'; then mv dist/admin "dist/$ADMIN_PATH"; else rm -rf dist/admin; fi

FROM caddy:2.8.4-alpine
COPY --from=build /app/dist /srv
COPY deploy/Caddyfile.portal /etc/caddy/Caddyfile
