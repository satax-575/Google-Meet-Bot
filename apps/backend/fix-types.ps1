# Script to regenerate Supabase types
# This will fix all remaining TypeScript errors

Write-Host "🔧 Regenerating Supabase types..." -ForegroundColor Cyan

npx supabase gen types typescript --project-id efrocfuetjysrkhllajs | Out-File -FilePath "src/db/types.ts" -Encoding utf8

if ($LASTEXITCODE -eq 0) {
    Write-Host "✅ Types regenerated successfully!" -ForegroundColor Green
    Write-Host "📝 Running type check..." -ForegroundColor Cyan
    npm run type-check
} else {
    Write-Host "❌ Failed to regenerate types" -ForegroundColor Red
    Write-Host ""
    Write-Host "Please run this command manually:" -ForegroundColor Yellow
    Write-Host "npx supabase gen types typescript --project-id efrocfuetjysrkhllajs > src/db/types.ts"
}
