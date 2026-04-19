#!/bin/bash
set -euo pipefail

# Production Backend Deployment Script
# Builds and deploys the backend API to Cloud Run via Cloud Build

echo "🚀 Starting backend deployment..."

PROJECT_ID=${GCP_PROJECT_ID:-"meet-bot-app"}
REGION=${CLOUD_RUN_REGION:-"asia-south1"}
SERVICE_NAME="meet-bot-backend"

echo "📋 Configuration:"
echo "  Project ID:   ${PROJECT_ID}"
echo "  Region:       ${REGION}"
echo "  Service Name: ${SERVICE_NAME}"

if ! command -v gcloud &> /dev/null; then
    echo "❌ gcloud CLI not found. Install: https://cloud.google.com/sdk/docs/install"
    exit 1
fi

gcloud config set project "${PROJECT_ID}"

echo "🔧 Enabling required APIs..."
gcloud services enable \
    run.googleapis.com \
    containerregistry.googleapis.com \
    cloudbuild.googleapis.com \
    secretmanager.googleapis.com \
    artifactregistry.googleapis.com

echo "🔐 Checking secrets..."
REQUIRED_SECRETS=(
    supabase-url supabase-service-role-key
    firebase-project-id firebase-client-email firebase-private-key
    redis-url gcp-storage-bucket-audio gcp-storage-bucket-exports
    openai-api-key gemini-api-key bot-webhook-secret
    cloud-run-bot-job-name cors-origin rate-limit-max rate-limit-window
)

MISSING=()
for secret in "${REQUIRED_SECRETS[@]}"; do
    if ! gcloud secrets describe "${secret}" --project="${PROJECT_ID}" &>/dev/null; then
        MISSING+=("${secret}")
    fi
done

if [ ${#MISSING[@]} -ne 0 ]; then
    echo "⚠️  Missing secrets: ${MISSING[*]}"
    echo "   Run: ./scripts/setup-secrets.sh"
    read -rp "Continue anyway? (y/N) " confirm
    [[ "${confirm}" =~ ^[Yy]$ ]] || exit 1
fi

echo "🏗️  Building and deploying via Cloud Build..."
gcloud builds submit \
    --config=apps/backend/cloudbuild.yaml \
    --project="${PROJECT_ID}" \
    .

SERVICE_URL=$(gcloud run services describe "${SERVICE_NAME}" \
    --region="${REGION}" \
    --format='value(status.url)' \
    --project="${PROJECT_ID}")

echo ""
echo "✅ Backend deployment complete!"
echo ""
echo "🌐 Service URL: ${SERVICE_URL}"
echo ""
echo "📝 Next steps:"
echo "  1. Test health:  curl ${SERVICE_URL}/api/health"
echo "  2. Update CORS:  echo -n '${SERVICE_URL}' | gcloud secrets versions add cors-origin --data-file=-"
echo "  3. Deploy bot:   ./scripts/deploy-bot.sh"
