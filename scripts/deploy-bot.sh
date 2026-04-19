#!/bin/bash
set -euo pipefail

# Production Bot Deployment Script
# Builds and deploys the bot as a Cloud Run Job

echo "🚀 Starting bot deployment..."

PROJECT_ID=${GCP_PROJECT_ID:-"meet-bot-app"}
REGION=${CLOUD_RUN_REGION:-"asia-south1"}
JOB_NAME=${CLOUD_RUN_BOT_JOB_NAME:-"meet-bot-job"}
IMAGE_NAME="gcr.io/${PROJECT_ID}/${JOB_NAME}"

echo "📋 Configuration:"
echo "  Project ID: ${PROJECT_ID}"
echo "  Region:     ${REGION}"
echo "  Job Name:   ${JOB_NAME}"
echo "  Image:      ${IMAGE_NAME}"

if ! command -v gcloud &> /dev/null; then
    echo "❌ gcloud CLI not found. Install: https://cloud.google.com/sdk/docs/install"
    exit 1
fi

gcloud config set project "${PROJECT_ID}"

echo "🔧 Enabling required APIs..."
gcloud services enable run.googleapis.com containerregistry.googleapis.com cloudbuild.googleapis.com secretmanager.googleapis.com

# Build from monorepo root so Dockerfile can access shared-types
echo "🏗️  Building Docker image..."
docker build \
    -t "${IMAGE_NAME}:latest" \
    -t "${IMAGE_NAME}:$(date +%Y%m%d-%H%M%S)" \
    -f apps/bot/Dockerfile \
    .

echo "📤 Pushing image to GCR..."
docker push "${IMAGE_NAME}:latest"

# All env vars the bot needs at runtime (secrets come from Secret Manager)
BOT_ENV_VARS="NODE_ENV=production,GCP_PROJECT_ID=${PROJECT_ID},PLAYWRIGHT_AUTH_DIR=/tmp/playwright-google-auth"

echo "🚀 Deploying Cloud Run Job..."
if gcloud run jobs describe "${JOB_NAME}" --region="${REGION}" &> /dev/null; then
    echo "  Updating existing job..."
    gcloud run jobs update "${JOB_NAME}" \
        --region="${REGION}" \
        --image="${IMAGE_NAME}:latest" \
        --memory=2Gi \
        --cpu=2 \
        --max-retries=0 \
        --task-timeout=3600s \
        --set-env-vars="${BOT_ENV_VARS}" \
        --set-secrets="WEBHOOK_SECRET=bot-webhook-secret:latest"
else
    echo "  Creating new job..."
    gcloud run jobs create "${JOB_NAME}" \
        --region="${REGION}" \
        --image="${IMAGE_NAME}:latest" \
        --memory=2Gi \
        --cpu=2 \
        --max-retries=0 \
        --task-timeout=3600s \
        --set-env-vars="${BOT_ENV_VARS}" \
        --set-secrets="WEBHOOK_SECRET=bot-webhook-secret:latest"
fi

echo "🔐 Granting backend service account permission to run the job..."
PROJECT_NUMBER=$(gcloud projects describe "${PROJECT_ID}" --format="value(projectNumber)")
COMPUTE_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"

gcloud run jobs add-iam-policy-binding "${JOB_NAME}" \
    --region="${REGION}" \
    --member="serviceAccount:${COMPUTE_SA}" \
    --role="roles/run.invoker" \
    --quiet

echo ""
echo "✅ Bot deployment complete!"
echo ""
echo "📝 Next steps:"
echo "  1. Upload Google auth cookies to Secret Manager (run setup-auth once)"
echo "  2. Test: gcloud run jobs execute ${JOB_NAME} --region=${REGION}"
echo "  3. Logs: gcloud logging read 'resource.type=cloud_run_job AND resource.labels.job_name=${JOB_NAME}' --limit 50"
