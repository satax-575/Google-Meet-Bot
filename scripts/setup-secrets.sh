#!/bin/bash
set -euo pipefail

# GCP Secret Manager Setup Script
# Reads values from apps/backend/.env and creates/updates all secrets

echo "🔐 Setting up GCP Secret Manager secrets..."

PROJECT_ID=${GCP_PROJECT_ID:-"meet-bot-app"}
ENV_FILE="apps/backend/.env"

if [ ! -f "${ENV_FILE}" ]; then
    echo "❌ Environment file not found: ${ENV_FILE}"
    exit 1
fi

if ! command -v gcloud &> /dev/null; then
    echo "❌ gcloud CLI not found. Install: https://cloud.google.com/sdk/docs/install"
    exit 1
fi

gcloud config set project "${PROJECT_ID}"
gcloud services enable secretmanager.googleapis.com

# Helper: read a value from .env file (handles quoted values and multi-line)
get_env_value() {
    local key=$1
    # Extract value, strip surrounding quotes, handle escaped newlines
    grep "^${key}=" "${ENV_FILE}" | head -1 | sed "s/^${key}=//" | sed 's/^"\(.*\)"$/\1/' | sed "s/^'\(.*\)'$/\1/"
}

# Helper: create or update a secret
upsert_secret() {
    local name=$1
    local value=$2

    if [ -z "${value}" ]; then
        echo "⚠️  Skipping ${name} (empty value)"
        return
    fi

    if gcloud secrets describe "${name}" --project="${PROJECT_ID}" &>/dev/null; then
        echo "📝 Updating: ${name}"
        printf '%s' "${value}" | gcloud secrets versions add "${name}" --data-file=- --project="${PROJECT_ID}"
    else
        echo "✨ Creating: ${name}"
        printf '%s' "${value}" | gcloud secrets create "${name}" \
            --data-file=- \
            --replication-policy="automatic" \
            --project="${PROJECT_ID}"
    fi
}

echo ""
echo "📖 Reading values from ${ENV_FILE}..."

# Read each value individually to handle multi-line (FIREBASE_PRIVATE_KEY)
SUPABASE_URL=$(get_env_value "SUPABASE_URL")
SUPABASE_SERVICE_ROLE_KEY=$(get_env_value "SUPABASE_SERVICE_ROLE_KEY")
FIREBASE_PROJECT_ID=$(get_env_value "FIREBASE_PROJECT_ID")
FIREBASE_CLIENT_EMAIL=$(get_env_value "FIREBASE_CLIENT_EMAIL")
# Firebase private key needs special handling for escaped newlines
FIREBASE_PRIVATE_KEY=$(grep "^FIREBASE_PRIVATE_KEY=" "${ENV_FILE}" | head -1 | sed 's/^FIREBASE_PRIVATE_KEY=//' | sed 's/^"//' | sed 's/"$//' | sed 's/\\n/\n/g')
REDIS_URL=$(get_env_value "REDIS_URL")
GCP_STORAGE_BUCKET_AUDIO=$(get_env_value "GCP_STORAGE_BUCKET_AUDIO")
GCP_STORAGE_BUCKET_EXPORTS=$(get_env_value "GCP_STORAGE_BUCKET_EXPORTS")
OPENAI_API_KEY=$(get_env_value "OPENAI_API_KEY")
GEMINI_API_KEY=$(get_env_value "GEMINI_API_KEY")
BOT_WEBHOOK_SECRET=$(get_env_value "BOT_WEBHOOK_SECRET")
CLOUD_RUN_BOT_JOB_NAME=$(get_env_value "CLOUD_RUN_BOT_JOB_NAME")
CORS_ORIGIN=$(get_env_value "CORS_ORIGIN")
RATE_LIMIT_MAX=$(get_env_value "RATE_LIMIT_MAX")
RATE_LIMIT_WINDOW=$(get_env_value "RATE_LIMIT_WINDOW")

echo ""
echo "🔐 Creating/updating secrets..."

upsert_secret "supabase-url"               "${SUPABASE_URL}"
upsert_secret "supabase-service-role-key"  "${SUPABASE_SERVICE_ROLE_KEY}"
upsert_secret "firebase-project-id"        "${FIREBASE_PROJECT_ID}"
upsert_secret "firebase-client-email"      "${FIREBASE_CLIENT_EMAIL}"
upsert_secret "firebase-private-key"       "${FIREBASE_PRIVATE_KEY}"
upsert_secret "redis-url"                  "${REDIS_URL}"
upsert_secret "gcp-storage-bucket-audio"   "${GCP_STORAGE_BUCKET_AUDIO}"
upsert_secret "gcp-storage-bucket-exports" "${GCP_STORAGE_BUCKET_EXPORTS}"
upsert_secret "openai-api-key"             "${OPENAI_API_KEY}"
upsert_secret "gemini-api-key"             "${GEMINI_API_KEY}"
upsert_secret "bot-webhook-secret"         "${BOT_WEBHOOK_SECRET}"
upsert_secret "cloud-run-bot-job-name"     "${CLOUD_RUN_BOT_JOB_NAME}"
upsert_secret "cors-origin"                "${CORS_ORIGIN}"
upsert_secret "rate-limit-max"             "${RATE_LIMIT_MAX}"
upsert_secret "rate-limit-window"          "${RATE_LIMIT_WINDOW}"

# Grant the default compute service account access to all secrets
echo ""
echo "🔑 Granting Cloud Run service account access to secrets..."
PROJECT_NUMBER=$(gcloud projects describe "${PROJECT_ID}" --format="value(projectNumber)")
SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"

SECRETS=(
    supabase-url supabase-service-role-key
    firebase-project-id firebase-client-email firebase-private-key
    redis-url gcp-storage-bucket-audio gcp-storage-bucket-exports
    openai-api-key gemini-api-key bot-webhook-secret
    cloud-run-bot-job-name cors-origin rate-limit-max rate-limit-window
)

for secret in "${SECRETS[@]}"; do
    if gcloud secrets describe "${secret}" --project="${PROJECT_ID}" &>/dev/null; then
        gcloud secrets add-iam-policy-binding "${secret}" \
            --member="serviceAccount:${SA}" \
            --role="roles/secretmanager.secretAccessor" \
            --project="${PROJECT_ID}" \
            --quiet
        echo "  ✓ ${secret}"
    fi
done

echo ""
echo "✅ Secret setup complete!"
echo ""
echo "📝 Next step: deploy the backend"
echo "   ./scripts/deploy-backend.sh"
