#!/bin/sh
# Garante que a pasta de dados existe e pertence ao usuário do aplicativo, depois roda o servidor sem ser root.
set -e
mkdir -p /data/uploads
if [ "$(id -u)" = "0" ]; then
    chown -R node:node /data
    exec setpriv --reuid=node --regid=node --init-groups "$@"
fi
exec "$@"
