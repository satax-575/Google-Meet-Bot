#!/bin/bash

# Script to regenerate Supabase types
# This will fix all remaining TypeScript errors

echo "🔧 Regenerating Supabase types..."

npx supabase gen types typescript --project-id efrocfuetjysrkhllajs > src/db/types.ts

if [ $? -eq 0 ]; then
  echo "✅ Types regenerated successfully!"
  echo "📝 Running type check..."
  npm run type-check
else
  echo "❌ Failed to regenerate types"
  echo ""
  echo "Please run this command manually:"
  echo "npx supabase gen types typescript --project-id efrocfuetjysrkhllajs > src/db/types.ts"
fi
