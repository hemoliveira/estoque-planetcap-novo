#!/usr/bin/env bash
# Gera um dump SQL completo do banco Neon a partir da DATABASE_URL em .env
# Uso: ./scripts/backup-db.sh  ou  bash scripts/backup-db.sh

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
ENV_FILE="$ROOT_DIR/.env"

if [ ! -f "$ENV_FILE" ]; then
    echo "Erro: Arquivo nao encontrado: $ENV_FILE" >&2
    exit 1
fi

LINE=$(grep -E '^DATABASE_URL=' "$ENV_FILE" | head -n 1 || true)
if [ -z "$LINE" ]; then
    echo "Erro: DATABASE_URL nao encontrada em $ENV_FILE" >&2
    exit 1
fi

RAW_URL="${LINE#DATABASE_URL=}"
# Remove aspas se existirem
RAW_URL="${RAW_URL%\"}"
RAW_URL="${RAW_URL#\"}"
RAW_URL="${RAW_URL%\'}"
RAW_URL="${RAW_URL#\'}"

REGEX='^postgres(ql)?://([^:]+):([^@]+)@([^/]+)/([^?]+)'
if [[ "$RAW_URL" =~ $REGEX ]]; then
    USER="${BASH_REMATCH[2]}"
    PASS_ENC="${BASH_REMATCH[3]}"
    HOST="${BASH_REMATCH[4]}"
    DB="${BASH_REMATCH[5]}"
else
    echo "Erro: Nao foi possivel interpretar DATABASE_URL. Formato esperado: postgresql://user:pass@host/db?params" >&2
    exit 1
fi

# Decodifica URL da senha
if command -v python3 &>/dev/null; then
    PASS=$(python3 -c "import urllib.parse, sys; print(urllib.parse.unquote(sys.argv[1]))" "$PASS_ENC")
elif command -v node &>/dev/null; then
    PASS=$(node -e "console.log(decodeURIComponent(process.argv[1]))" "$PASS_ENC")
else
    PASS=$(printf '%b' "${PASS_ENC//%/\\x}")
fi

# Usa o endpoint direto (sem pooler) para o dump, conforme recomendado pela Neon
DIRECT_HOST="${HOST//-pooler./.}"

if ! command -v pg_dump &>/dev/null; then
    echo "Erro: pg_dump nao encontrado no PATH." >&2
    echo "Instale no Linux com: sudo apt update && sudo apt install -y postgresql-client" >&2
    exit 1
fi

BACKUPS_DIR="$ROOT_DIR/backups"
mkdir -p "$BACKUPS_DIR"

TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
OUT_FILE="$BACKUPS_DIR/estoque_backup_${TIMESTAMP}.sql"

CONN_STRING="postgresql://${USER}@${DIRECT_HOST}/${DB}?sslmode=require"

echo "Conectando a ${DIRECT_HOST}..."
echo "Usando pg_dump em: $(command -v pg_dump)"
echo "Gerando dump em ${OUT_FILE}"

PGPASSWORD="$PASS" pg_dump "$CONN_STRING" --no-owner --no-privileges -F p -f "$OUT_FILE"

echo "Backup concluido: ${OUT_FILE}"
