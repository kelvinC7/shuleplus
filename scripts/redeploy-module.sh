#!/bin/bash
# Redeploy a single ShulePlus module if its paths-filter flag is "true".
# Usage:
#   bash scripts/redeploy-module.sh <true|false> <ModuleDir> <pm_backend> <pm_frontend>
#   bash scripts/redeploy-module.sh KaziAvance
#   bash scripts/redeploy-module.sh TichaPortal
#
# Relies on production port/subdomain maps below (same as deploy-all-modules.sh).
set -uo pipefail

CHANGED="${1:-false}"
MOD="${2:-}"
PMBACK="${3:-}"
PMFRONT="${4:-}"

declare -A PM_BACK=(
  [Authentication]=auth-api
  [Academic]=academic-api [TichaPortal]=ticha-api [TeacherPortal]=ticha-api [SchoolFeesPortal]=fees-api
  [Budget]=budget-api [Payroll]=payroll-api [HR]=hr-api [Attendance]=attendance-api
  [ActionPlanMIS]=action-plan-api [ProcurementMIS]=procurement-api
  [InventoryMIS]=inventory-api [AssetsPortal]=assets-api [Cafeteria]=canteen-api
  [Timetable]=timetable-api [ParentMIS]=parents-api [NesaDashboard]=nesa-api
  [BabyeyiWizard]=babyeyi-api [KaziAvance]=kazi-api [StudentDiscpline]=discipline-api
  [SampleModule]=demo-api [ShuleKitMIS]=materials-api [TaskMIS]=tasks-api
  [SchoolUniformMIS]=uniform-api [StudentManagement]=student-management-api
  [Library]=library-api
  [MiniWebsite]=mini-website-api
  [PrintCardMIS]=print-card-api
  [InternalChat]=chat-api
  [ShuleTrip]=shule-trip-api
  [Transport]=transport-api
  [SchoolRepresentative]=director-console-api
  [DirectorConsole]=director-console-api
)
declare -A PM_FRONT=(
  [Authentication]=auth-web
  [Academic]=academic-web [TichaPortal]=ticha-web [TeacherPortal]=ticha-web [SchoolFeesPortal]=fees-web
  [Budget]=budget-web [Payroll]=payroll-web [HR]=hr-web [Attendance]=attendance-web
  [ActionPlanMIS]=action-plan-web [ProcurementMIS]=procurement-web
  [InventoryMIS]=inventory-web [AssetsPortal]=assets-web [Cafeteria]=canteen-web
  [Timetable]=timetable-web [ParentMIS]=parents-web [NesaDashboard]=nesa-web
  [BabyeyiWizard]=babyeyi-web [KaziAvance]=kazi-web [StudentDiscpline]=discipline-web
  [SampleModule]=demo-web [ShuleKitMIS]=materials-web [TaskMIS]=tasks-web
  [SchoolUniformMIS]=uniform-web [StudentManagement]=student-management-web
  [Library]=library-web
  [MiniWebsite]=mini-website-web
  [PrintCardMIS]=print-card-web
  [InternalChat]=chat-web
  [ShuleTrip]=shule-trip-web
  [Transport]=transport-web
  [SchoolRepresentative]=director-console-web
  [DirectorConsole]=director-console-web
)

# `bash scripts/redeploy-module.sh KaziAvance` used to print skip (unchanged)
# because $1 was treated as the true/false flag.
if [ "$CHANGED" != "true" ] && [ "$CHANGED" != "false" ] && [ -n "$CHANGED" ] && [ -z "$MOD" ]; then
  MOD="$CHANGED"
  CHANGED="true"
fi

if [ "$CHANGED" != "true" ]; then
  echo "  skip $MOD (unchanged)"
  exit 0
fi

PMBACK="${PMBACK:-${PM_BACK[$MOD]:-}}"
PMFRONT="${PMFRONT:-${PM_FRONT[$MOD]:-}}"

REPO="${REPO:-/root/apps/shuleplus/ShulePlus}"
LOG="${LOG:-/tmp/deploy-changed.log}"

# Director Console (merged branch UI) is deployed as SchoolRepresentative web (Vite static dist).
if [ "$MOD" = "SchoolRepresentative" ] || [ "$MOD" = "DirectorConsole" ]; then
  DCDIR="$REPO/director-console"
  echo "" | tee -a "$LOG"
  echo "===== REDEPLOY $MOD (director-console static build) =====" | tee -a "$LOG"
  if [ ! -d "$DCDIR" ]; then
    echo "  ERROR: $DCDIR not found" | tee -a "$LOG"
    exit 1
  fi
  cd "$DCDIR" || exit 1
  if [ ! -f .env.production ] && [ -f .env.example ]; then
    echo "  [frontend] bootstrapping .env.production from .env.example" | tee -a "$LOG"
    cp .env.example .env.production
  fi
  echo "  [frontend] npm install..." | tee -a "$LOG"
  npm install >> "$LOG" 2>&1
  echo "  [frontend] npm run build..." | tee -a "$LOG"
  npm run build >> "$LOG" 2>&1
  if [ ! -f dist/index.html ]; then
    echo "  ERROR: director-console build failed (dist/index.html missing)" | tee -a "$LOG"
    exit 1
  fi
  pm2 delete director-console-web director-console-api school-representative-web school-representative-api >/dev/null 2>&1 || true
  echo "  [frontend] built $DCDIR/dist (serve via nginx as SchoolRepresentative)" | tee -a "$LOG"
  echo "  DONE $MOD" | tee -a "$LOG"
  exit 0
fi

PMBACK="${PMBACK:-${PM_BACK[$MOD]:-}}"
PMFRONT="${PMFRONT:-${PM_FRONT[$MOD]:-}}"

if [ -z "$MOD" ] || [ -z "$PMBACK" ]; then
  echo "Usage: $0 <true|false> <ModuleDir> <pm_backend> <pm_frontend>" >&2
  echo "   or: $0 <ModuleDir>" >&2
  exit 1
fi

declare -A BACKEND_PORT=(
  [Authentication]=4001
  [Academic]=4002 [TeacherPortal]=4003 [TichaPortal]=4003 [SchoolFeesPortal]=4004 [Budget]=4005
  [Payroll]=4006 [HR]=4007 [Attendance]=4008 [ActionPlanMIS]=4009 [ProcurementMIS]=4010
  [InventoryMIS]=4011 [AssetsPortal]=4012 [Cafeteria]=4013 [Timetable]=4014 [ParentMIS]=4015
  [NesaDashboard]=4016 [BabyeyiWizard]=4017 [KaziAvance]=4018 [StudentDiscpline]=4019 [SampleModule]=4020
  [ShuleKitMIS]=4021 [TaskMIS]=4022 [SchoolUniformMIS]=4023 [StudentManagement]=4024
  [Library]=4025
  [MiniWebsite]=4026
  [PrintCardMIS]=4028
  [InternalChat]=4029
  [ShuleTrip]=4033
  [Transport]=4034
)
declare -A FRONTEND_PORT=(
  [Authentication]=6100
  [Academic]=6101 [TeacherPortal]=6102 [TichaPortal]=6102 [SchoolFeesPortal]=6103 [Budget]=6104
  [Payroll]=6105 [HR]=6106 [Attendance]=6107 [ActionPlanMIS]=6108 [ProcurementMIS]=6109
  [InventoryMIS]=6110 [AssetsPortal]=6111 [Cafeteria]=6112 [Timetable]=6113 [ParentMIS]=6114
  [NesaDashboard]=6115 [BabyeyiWizard]=6116 [KaziAvance]=6117 [StudentDiscpline]=6118 [SampleModule]=6119
  [ShuleKitMIS]=6120 [TaskMIS]=6121 [SchoolUniformMIS]=6122 [StudentManagement]=6123
  [Library]=6124
  [MiniWebsite]=6127
  [PrintCardMIS]=6128
  [InternalChat]=6129
  [ShuleTrip]=6130
  [Transport]=6131
)
# API host used in frontend .env.production (without scheme)
declare -A API_HOST=(
  [Authentication]=api.shuleplus.rw
  [Academic]=academic-api.shuleplus.rw [TeacherPortal]=ticha-api.shuleplus.rw [TichaPortal]=ticha-api.shuleplus.rw
  [SchoolFeesPortal]=fees-api.shuleplus.rw [Budget]=budget-api.shuleplus.rw
  [Payroll]=payroll-api.shuleplus.rw [HR]=hr-api.shuleplus.rw
  [Attendance]=attendance-api.shuleplus.rw [ActionPlanMIS]=action-plan-api.shuleplus.rw
  [ProcurementMIS]=procurement-api.shuleplus.rw [InventoryMIS]=inventory-api.shuleplus.rw
  [AssetsPortal]=assets-api.shuleplus.rw [Cafeteria]=canteen-api.shuleplus.rw
  [Timetable]=timetable-api.shuleplus.rw [ParentMIS]=parents-api.shuleplus.rw
  [NesaDashboard]=nesa-api.shuleplus.rw [BabyeyiWizard]=babyeyi-api.shuleplus.rw
  [KaziAvance]=kazi-api.shuleplus.rw [StudentDiscpline]=discipline-api.shuleplus.rw
  [SampleModule]=demo-api.shuleplus.rw [ShuleKitMIS]=materials-api.shuleplus.rw
  [TaskMIS]=tasks-api.shuleplus.rw [SchoolUniformMIS]=uniform-api.shuleplus.rw
  [StudentManagement]=studentmanagement-api.shuleplus.rw
  [Library]=library-api.shuleplus.rw
  [MiniWebsite]=website-api.shuleplus.rw
  [PrintCardMIS]=printcard-api.shuleplus.rw
  [InternalChat]=shulechat-api.shuleplus.rw
  [ShuleTrip]=shuletrip-api.shuleplus.rw
  [Transport]=transport-api.shuleplus.rw
)
declare -A FE_HOST=(
  [Authentication]=app.shuleplus.rw
  [Academic]=academic.shuleplus.rw [TeacherPortal]=ticha.shuleplus.rw [TichaPortal]=ticha.shuleplus.rw
  [SchoolFeesPortal]=fees.shuleplus.rw [Budget]=budget.shuleplus.rw
  [Payroll]=payroll.shuleplus.rw [HR]=hr.shuleplus.rw
  [Attendance]=attendance.shuleplus.rw [ActionPlanMIS]=action-plan.shuleplus.rw
  [ProcurementMIS]=procurement.shuleplus.rw [InventoryMIS]=inventory.shuleplus.rw
  [AssetsPortal]=assets.shuleplus.rw [Cafeteria]=canteen.shuleplus.rw
  [Timetable]=timetable.shuleplus.rw [ParentMIS]=parents.shuleplus.rw
  [NesaDashboard]=nesa.shuleplus.rw [BabyeyiWizard]=babyeyi.shuleplus.rw
  [KaziAvance]=kazi.shuleplus.rw [StudentDiscpline]=discipline.shuleplus.rw
  [SampleModule]=demo.shuleplus.rw [ShuleKitMIS]=materials.shuleplus.rw
  [TaskMIS]=tasks.shuleplus.rw [SchoolUniformMIS]=uniform.shuleplus.rw
  [StudentManagement]=studentmanagement.shuleplus.rw
  [Library]=library.shuleplus.rw
  [MiniWebsite]=website.shuleplus.rw
  [PrintCardMIS]=printcard.shuleplus.rw
  [InternalChat]=shulechat.shuleplus.rw
  [ShuleTrip]=shuletrip.shuleplus.rw
  [Transport]=transport.shuleplus.rw
)
declare -A FRONTEND_DIR=(
  [Academic]=Frontend_react
  [StudentManagement]=Frontend_react
  [ShuleTrip]=Frontend_react
)

# Vite modules: Nginx serves dist/ â€” no PM2 frontend process
STATIC_MODULES=(Academic ShuleKitMIS StudentManagement TichaPortal TeacherPortal MiniWebsite InternalChat ShuleTrip SchoolRepresentative DirectorConsole)

is_static() {
  local m="$1"
  for s in "${STATIC_MODULES[@]}"; do
    [ "$s" == "$m" ] && return 0
  done
  return 1
}

BDIR="$REPO/$MOD/Backend"
FDIRNAME="${FRONTEND_DIR[$MOD]:-Frontend}"
FDIR="$REPO/$MOD/$FDIRNAME"
BPORT="${BACKEND_PORT[$MOD]:-}"
FPORT="${FRONTEND_PORT[$MOD]:-}"
APIHOST="${API_HOST[$MOD]:-}"
FEHOST="${FE_HOST[$MOD]:-}"

# TichaPortal: Vite app at TichaPortal/ + Express BFF at TichaPortal/backend
if [ "$MOD" = "TichaPortal" ] || [ "$MOD" = "TeacherPortal" ]; then
  BDIR="$REPO/TichaPortal/backend"
  FDIR="$REPO/TichaPortal"
  BPORT="${BACKEND_PORT[TichaPortal]:-${BACKEND_PORT[TeacherPortal]:-$BPORT}}"
  FPORT="${FRONTEND_PORT[TichaPortal]:-${FRONTEND_PORT[TeacherPortal]:-$FPORT}}"
  APIHOST="${API_HOST[TichaPortal]:-${API_HOST[TeacherPortal]:-$APIHOST}}"
  FEHOST="${FE_HOST[TichaPortal]:-${FE_HOST[TeacherPortal]:-$FEHOST}}"
fi

echo "" | tee -a "$LOG"
echo "===== REDEPLOY $MOD =====" | tee -a "$LOG"

# ---------------- Backend ----------------
if [ -d "$BDIR" ]; then
  cd "$BDIR" || exit 1

  if [ ! -f .env ] && [ -f .env.example ]; then
    echo "  [backend] bootstrapping .env from .env.example" | tee -a "$LOG"
    cp .env.example .env
  fi

  if [ "$MOD" = "Library" ] && [ -f "$REPO/scripts/fix-library-db.sh" ]; then
    echo "  [backend] ensure Library database + DATABASE_URL..." | tee -a "$LOG"
    bash "$REPO/scripts/fix-library-db.sh" --prepare-only >> "$LOG" 2>&1 || true
  fi

  if [ "$MOD" = "PrintCardMIS" ] && [ -f "$REPO/scripts/fix-print-card-db.sh" ]; then
    echo "  [backend] ensure Print Card database + DATABASE_URL..." | tee -a "$LOG"
    bash "$REPO/scripts/fix-print-card-db.sh" --prepare-only >> "$LOG" 2>&1 || true
  fi

  if [ "$MOD" = "ShuleTrip" ] && [ -f "$REPO/scripts/fix-shule-trip-db.sh" ]; then
    echo "  [backend] ensure ShuleTrip database + DATABASE_URL..." | tee -a "$LOG"
    bash "$REPO/scripts/fix-shule-trip-db.sh" --prepare-only >> "$LOG" 2>&1 || true
  fi

  if [ "$MOD" = "Transport" ] && [ -f "$REPO/scripts/fix-transport-db.sh" ]; then
    echo "  [backend] ensure Transport database + DATABASE_URL..." | tee -a "$LOG"
    bash "$REPO/scripts/fix-transport-db.sh" --prepare-only >> "$LOG" 2>&1 || {
      echo "  [backend] ERROR: fix-transport-db failed â€” check DATABASE_URL / transport_db" | tee -a "$LOG"
      tail -n 40 "$LOG" | tee -a "$LOG" || true
      exit 1
    }
  fi

  if [ "$MOD" = "MiniWebsite" ] && [ -f "$REPO/scripts/fix-miniwebsite-db.sh" ]; then
    echo "  [backend] ensure MiniWebsite database + schema..." | tee -a "$LOG"
    bash "$REPO/scripts/fix-miniwebsite-db.sh" --prepare-only >> "$LOG" 2>&1 || true
  fi

  if { [ "$MOD" = "TichaPortal" ] || [ "$MOD" = "TeacherPortal" ]; } && [ -f "$REPO/scripts/fix-ticha-db.sh" ]; then
    echo "  [backend] ensure TichaPortal database + DATABASE_URL (Round Roll Call)..." | tee -a "$LOG"
    bash "$REPO/scripts/fix-ticha-db.sh" --prepare-only >> "$LOG" 2>&1 || {
      echo "  [backend] WARNING: fix-ticha-db failed â€” Round Roll Call may fall back to JSON" | tee -a "$LOG"
      tail -n 30 "$LOG" | tee -a "$LOG" || true
    }
  fi

  if [ "$MOD" = "BabyeyiWizard" ] && [ -f "$REPO/scripts/fix-babyeyi-db.sh" ]; then
    echo "  [backend] ensure BabyeyiWizard database + schema (tenants)..." | tee -a "$LOG"
    bash "$REPO/scripts/fix-babyeyi-db.sh" --prepare-only >> "$LOG" 2>&1 || {
      echo "  [backend] ERROR: fix-babyeyi-db failed â€” tenants table missing" | tee -a "$LOG"
      tail -n 30 "$LOG" | tee -a "$LOG" || true
      exit 1
    }
  fi

  echo "  [backend] npm install..." | tee -a "$LOG"
  npm install >> "$LOG" 2>&1
  find node_modules/.bin -type f -exec chmod +x {} \; 2>/dev/null || true

  if [ -n "$BPORT" ] && [ -f .env ]; then
    if grep -q "^PORT=" .env; then
      sed -i "s/^PORT=.*/PORT=$BPORT/" .env
    else
      echo "PORT=$BPORT" >> .env
    fi
  fi

  # Production: align JWT with IAM + allow module UI origin (code also allows *.shuleplus.rw)
  if [ -f .env ] && [ "$MOD" != "Authentication" ]; then
    AUTH_ENV="$REPO/Authentication/Backend/.env"
    if [ -f "$AUTH_ENV" ]; then
      AUTH_JWT=$(grep '^JWT_ACCESS_SECRET=' "$AUTH_ENV" | head -1 | cut -d= -f2- || true)
      AUTH_KEY=$(grep -E '^(MODULE_PROVISIONING_KEY|PLATFORM_SERVICE_KEY)=' "$AUTH_ENV" | head -1 | cut -d= -f2- || true)
      if [ -n "$AUTH_JWT" ]; then
        if grep -q '^JWT_ACCESS_SECRET=' .env; then
          sed -i "s|^JWT_ACCESS_SECRET=.*|JWT_ACCESS_SECRET=$AUTH_JWT|" .env
        else
          echo "JWT_ACCESS_SECRET=$AUTH_JWT" >> .env
        fi
      fi
      if [ -n "$AUTH_KEY" ]; then
        if grep -q '^PLATFORM_SERVICE_KEY=' .env; then
          sed -i "s|^PLATFORM_SERVICE_KEY=.*|PLATFORM_SERVICE_KEY=$AUTH_KEY|" .env
        else
          echo "PLATFORM_SERVICE_KEY=$AUTH_KEY" >> .env
        fi
        if grep -q '^SERVICE_API_KEY=' .env; then
          sed -i "s|^SERVICE_API_KEY=.*|SERVICE_API_KEY=$AUTH_KEY|" .env
        else
          echo "SERVICE_API_KEY=$AUTH_KEY" >> .env
        fi
      fi
    fi
    if [ -n "$FEHOST" ]; then
      # Web module hosts + Capacitor APK origins (Android https://localhost, iOS capacitor://localhost)
      MOBILE_CORS=",capacitor://localhost,ionic://localhost,https://localhost,http://localhost"
      CORS_VAL="https://${FEHOST},https://${APIHOST},https://shuleplus.rw,https://app.shuleplus.rw,https://www.shuleplus.rw,https://parents.shuleplus.rw${MOBILE_CORS}"
      if grep -q '^CORS_ORIGIN=' .env; then
        sed -i "s|^CORS_ORIGIN=.*|CORS_ORIGIN=$CORS_VAL|" .env
      else
        echo "CORS_ORIGIN=$CORS_VAL" >> .env
      fi
      if grep -q '^FRONTEND_URL=' .env; then
        sed -i "s|^FRONTEND_URL=.*|FRONTEND_URL=https://${FEHOST}|" .env
      else
        echo "FRONTEND_URL=https://${FEHOST}" >> .env
      fi
    fi
    # â”€â”€ Universal cross-service URL patching â”€â”€
    # Maps every known dev-port default to the correct production port.
    # Only patches vars that already exist in .env (avoids adding unused vars).
    declare -A SVC_URL=(
      [IAM_API_URL]="http://localhost:4001/api/v1"
      [STUDENT_MANAGEMENT_API_URL]="http://localhost:4024/api"
      [STUDENT_MANAGEMENT_URL]="http://localhost:4024/api"
      [ACADEMIC_API_URL]="http://localhost:4002/api"
      [HR_API_URL]="http://localhost:4007/api"
      [ATTENDANCE_API_URL]="http://localhost:4008/api"
      [PAYROLL_API_URL]="http://localhost:4006/api"
      [TIMETABLE_API_URL]="http://localhost:4014/api"
      [STUDENT_DISCIPLINE_API_URL]="http://localhost:4019/api"
      [BABYEYI_API_URL]="http://localhost:4017/api"
      [NESA_API_URL]="http://localhost:4016/api"
      [CANTEEN_API_URL]="http://localhost:4013/api"
      [INVENTORY_API_URL]="http://localhost:4011/api"
      [SCHOOL_FEES_API_URL]="http://localhost:4004/api"
      [PARENTMIS_WEBHOOK_URL]="http://localhost:4015/api/webhooks/discipline"
      [NOTIFICATION_SERVICE_URL]="http://localhost:4001/api/v1/notifications"
      [SHULEKIT_API_URL]="http://localhost:4021/api"
      [TEACHER_PORTAL_URL]="http://localhost:4003/api"
      [TICHA_PORTAL_API_URL]="http://localhost:4003/api"
      [KAZI_API_URL]="http://localhost:4018"
      [PUBLIC_API_URL]="http://localhost:${BPORT}/api"
      # Fees â†’ ParentMIS in-app reminders (webhook). Default localhost:3048 only works in dev.
      [PARENT_MIS_API_URL]="http://localhost:4015/api"
    )
    for KEY in "${!SVC_URL[@]}"; do
      VAL="${SVC_URL[$KEY]}"
      if grep -q "^${KEY}=" .env; then
        sed -i "s|^${KEY}=.*|${KEY}=${VAL}|" .env
      fi
    done
    # PUBLIC_BASE_URL must be the public API host (browser-reachable), not localhost
    if grep -q '^PUBLIC_BASE_URL=' .env; then
      if [ -n "$APIHOST" ]; then
        sed -i "s|^PUBLIC_BASE_URL=.*|PUBLIC_BASE_URL=https://${APIHOST}|" .env
      else
        sed -i "s|^PUBLIC_BASE_URL=.*|PUBLIC_BASE_URL=http://localhost:${BPORT}|" .env
      fi
    elif [ -n "$APIHOST" ]; then
      echo "PUBLIC_BASE_URL=https://${APIHOST}" >> .env
    fi
    # Fees cross-service URLs MUST exist in .env â€” older files lack them and env.ts
    # falls back to dead dev ports, so every cross-module call fails silently.
    if [ "$MOD" = "SchoolFeesPortal" ] && [ -f .env ]; then
      while IFS='|' read -r KEY VAL WHY; do
        [ -z "$KEY" ] && continue
        if ! grep -q "^${KEY}=" .env; then
          echo "${KEY}=${VAL}" >> .env
          echo "  [backend] added ${KEY} (was missing â€” ${WHY})" | tee -a "$LOG"
        fi
      done <<'EOF'
PARENT_MIS_API_URL|http://localhost:4015/api|in-app reminders were silently dropped
STUDENT_MANAGEMENT_API_URL|http://localhost:4024/api|student/class/parent lookups silently failed
BABYEYI_API_URL|http://localhost:4017/api|Babyeyi fee-structure items failed to load
NOTIFICATION_SERVICE_URL|http://localhost:4001/api/v1/notifications|notification dispatch failed
IAM_API_URL|http://localhost:4001/api/v1|IAM service calls failed
PAYMENT_AUTH_URL|https://shuleplus.rw/api/v1/developers/oauth/token|payment provider OAuth token endpoint
PAYMENT_VALIDATION_URL|https://fees.shuleplus.rw/api/integrations/payments/validate|provider student/fee validation callback
PAYMENT_NOTIFICATION_URL|https://fees.shuleplus.rw/api/integrations/payments/notify|provider payment notification callback
PAYMENT_REVERSAL_URL|https://fees.shuleplus.rw/api/integrations/payments/reverse|provider reversal callback
PAYMENT_CALLBACK_URL|https://fees.shuleplus.rw/api/integrations/payments/callback|provider generic payment callback
EOF
      if ! grep -q '^PAYMENT_INTEGRATION_API_KEY=' .env; then
        echo "  [backend] WARNING: PAYMENT_INTEGRATION_API_KEY is missing â€” payment callbacks will return 503" | tee -a "$LOG"
      fi
    fi
    # Academic exam planning reads Config Class courses from Timetable â€” missing/wrong
    # TIMETABLE_API_URL falls back to dead dev port 3010 and shows "fetch failed" in UI.
    if [ "$MOD" = "Academic" ] && [ -f .env ]; then
      while IFS='|' read -r KEY VAL WHY; do
        [ -z "$KEY" ] && continue
        if grep -q "^${KEY}=" .env; then
          sed -i "s|^${KEY}=.*|${KEY}=${VAL}|" .env
        else
          echo "${KEY}=${VAL}" >> .env
          echo "  [backend] added ${KEY} (was missing â€” ${WHY})" | tee -a "$LOG"
        fi
      done <<'EOF'
IAM_API_URL|http://localhost:4001/api/v1|IAM users and org context
IAM_PUBLIC_ORIGIN|https://shuleplus.rw|browser-loadable school logos on report cards
STUDENT_MANAGEMENT_API_URL|http://localhost:4024/api|classes and students for exam catalog
STUDENT_MANAGEMENT_PUBLIC_URL|https://studentmanagement-api.shuleplus.rw|student photos on report cards
TIMETABLE_API_URL|http://localhost:4014/api|Smart Timetable Config Class courses
SCHOOL_FEES_API_URL|http://localhost:4004/api|exam fee eligibility lookups
TICHA_PORTAL_API_URL|http://localhost:4003/api|teacher permissions and round roll call via Ticha BFF
PARENT_PORTAL_PUBLIC_URL|https://parents.shuleplus.rw|report card QR verify landing
REPORT_VERIFY_PUBLIC_URL|https://parents.shuleplus.rw/verify/report|explicit QR destination on PDFs
ACADEMIC_PUBLIC_FRONTEND_URL|https://academic.shuleplus.rw|fallback verify page if parent URL unset
EOF
      if ! curl -sf --max-time 3 http://localhost:4014/api/health >/dev/null 2>&1; then
        echo "  [warn] timetable-api (:4014) not reachable â€” exam catalog needs Timetable running" | tee -a "$LOG"
      fi
    fi
    if [ "$MOD" = "PrintCardMIS" ] && [ -f .env ]; then
      while IFS='|' read -r KEY VAL WHY; do
        [ -z "$KEY" ] && continue
        if grep -q "^${KEY}=" .env; then
          sed -i "s|^${KEY}=.*|${KEY}=${VAL}|" .env
        else
          echo "${KEY}=${VAL}" >> .env
          echo "  [backend] added ${KEY} (was missing â€” ${WHY})" | tee -a "$LOG"
        fi
      done <<'EOF'
IAM_API_URL|http://localhost:4001/api/v1|school list and org profile
STUDENT_MANAGEMENT_API_URL|http://localhost:4024/api|student cards and photos
HR_API_URL|http://localhost:4007/api|staff cards and photos
TIMETABLE_API_URL|http://localhost:4014/api|education level labels
EOF
    fi
    if [ "$MOD" = "Transport" ] && [ -f .env ]; then
      while IFS='|' read -r KEY VAL WHY; do
        [ -z "$KEY" ] && continue
        if grep -q "^${KEY}=" .env; then
          sed -i "s|^${KEY}=.*|${KEY}=${VAL}|" .env
        else
          echo "${KEY}=${VAL}" >> .env
          echo "  [backend] added ${KEY} (was missing â€” ${WHY})" | tee -a "$LOG"
        fi
      done <<'EOF'
IAM_API_URL|http://localhost:4001/api/v1|IAM login and org context
STUDENT_MANAGEMENT_API_URL|http://localhost:4024/api|learner roster and RFID cards
PARENT_MIS_API_URL|http://localhost:4015/api|parent transport webhook and portal queue
INTERNAL_CHAT_API_URL|http://localhost:4029/api|parent SMS on boarding events
NOTIFICATION_SERVICE_URL|http://localhost:4001/api/v1/notifications|IAM notification fan-out
EOF
      if grep -q '^MODULE_SLUG=' .env; then
        sed -i 's|^MODULE_SLUG=.*|MODULE_SLUG=transport|' .env
      else
        echo 'MODULE_SLUG=transport' >> .env
      fi
    fi
    if [ "$MOD" = "ParentMIS" ] && [ -f .env ]; then
      while IFS='|' read -r KEY VAL WHY; do
        [ -z "$KEY" ] && continue
        if grep -q "^${KEY}=" .env; then
          sed -i "s|^${KEY}=.*|${KEY}=${VAL}|" .env
        else
          echo "${KEY}=${VAL}" >> .env
          echo "  [backend] added ${KEY} (was missing â€” ${WHY})" | tee -a "$LOG"
        fi
      done <<'EOF'
STUDENT_MANAGEMENT_API_URL|http://localhost:4024/api|parent login and student profiles
ACADEMIC_API_URL|http://localhost:4002/api|Ticha marks and assessment schedule for parent portal
STUDENT_MANAGEMENT_PUBLIC_URL|https://studentmanagement-api.shuleplus.rw|browser-facing student photos
SCHOOL_FEES_API_URL|http://localhost:4004/api|fee statements and payments
ATTENDANCE_API_URL|http://localhost:4008/api|attendance records
TIMETABLE_API_URL|http://localhost:4014/api|class timetable and period attendance
DISCIPLINE_API_URL|http://localhost:4019/api|discipline incidents
TRANSPORT_API_URL|http://localhost:4034/api|bus tracking
SHULEKIT_API_URL|http://localhost:4021/api|store catalog and orders
CANTEEN_API_URL|http://localhost:4013/api|canteen wallet
PUBLIC_SITE_URL|https://shuleplus.rw|smart-card QR links
INTERNAL_CHAT_API_URL|http://localhost:4029/api|parent SMS packages via ShuleChat API
EOF
      if grep -q '^MODULE_SLUG=' .env; then
        sed -i 's|^MODULE_SLUG=.*|MODULE_SLUG=parent-mis|' .env
      else
        echo 'MODULE_SLUG=parent-mis' >> .env
      fi
    fi
    if [ "$MOD" = "ActionPlanMIS" ] && [ -f .env ]; then
      while IFS='|' read -r KEY VAL WHY; do
        [ -z "$KEY" ] && continue
        if grep -q "^${KEY}=" .env; then
          sed -i "s|^${KEY}=.*|${KEY}=${VAL}|" .env
        else
          echo "${KEY}=${VAL}" >> .env
          echo "  [backend] added ${KEY} (was missing â€” ${WHY})" | tee -a "$LOG"
        fi
      done <<'EOF'
BUDGET_API_URL|http://localhost:4004/api|School Budget module for expense lines
IAM_API_URL|http://localhost:4001/api/v1|school profile and logo from Authentication
UPLOAD_DIR|uploads|evidence file storage
EOF
      mkdir -p uploads
    fi
    if [ "$MOD" = "ProcurementMIS" ] && [ -f .env ]; then
      while IFS='|' read -r KEY VAL WHY; do
        [ -z "$KEY" ] && continue
        if grep -q "^${KEY}=" .env; then
          sed -i "s|^${KEY}=.*|${KEY}=${VAL}|" .env
        else
          echo "${KEY}=${VAL}" >> .env
          echo "  [backend] added ${KEY} (was missing â€” ${WHY})" | tee -a "$LOG"
        fi
      done <<'EOF'
IAM_API_URL|http://localhost:4001/api/v1|academic year/term and school profile (logo, location, website) from Authentication
INVENTORY_API_URL|http://localhost:4011/api|item catalogue matching for Excel imports
EOF
      if grep -q '^MODULE_SLUG=' .env; then
        sed -i 's|^MODULE_SLUG=.*|MODULE_SLUG=procurement-mis|' .env
      else
        echo 'MODULE_SLUG=procurement-mis' >> .env
      fi
      # QR verification links must point at the public procurement frontend.
      if [ -n "$FEHOST" ]; then
        if grep -q '^PUBLIC_APP_URL=' .env; then
          sed -i "s|^PUBLIC_APP_URL=.*|PUBLIC_APP_URL=https://${FEHOST}|" .env
        else
          echo "PUBLIC_APP_URL=https://${FEHOST}" >> .env
        fi
      fi
    fi
    if [ "$MOD" = "SchoolUniformMIS" ] && [ -f .env ]; then
      while IFS='|' read -r KEY VAL WHY; do
        [ -z "$KEY" ] && continue
        if grep -q "^${KEY}=" .env; then
          sed -i "s|^${KEY}=.*|${KEY}=${VAL}|" .env
        else
          echo "${KEY}=${VAL}" >> .env
          echo "  [backend] added ${KEY} (was missing â€” ${WHY})" | tee -a "$LOG"
        fi
      done <<'EOF'
IAM_API_URL|http://localhost:4001/api/v1|school profile and academic settings from Authentication
STUDENT_MANAGEMENT_API_URL|http://localhost:4024/api|student roster sync (Student Management is canonical)
EOF
      if grep -q '^MODULE_SLUG=' .env; then
        sed -i 's|^MODULE_SLUG=.*|MODULE_SLUG=school-uniform|' .env
      else
        echo 'MODULE_SLUG=school-uniform' >> .env
      fi
    fi
    if [ "$MOD" = "KaziAvance" ] && [ -f .env ]; then
      while IFS='|' read -r KEY VAL WHY; do
        [ -z "$KEY" ] && continue
        if grep -q "^${KEY}=" .env; then
          sed -i "s|^${KEY}=.*|${KEY}=${VAL}|" .env
        else
          echo "${KEY}=${VAL}" >> .env
          echo "  [backend] added ${KEY} (was missing â€” ${WHY})" | tee -a "$LOG"
        fi
      done <<'EOF'
IAM_API_URL|http://localhost:4001/api/v1|IAM users for eligibility
HR_API_URL|http://localhost:4007/api|HR staff directory
PAYROLL_API_URL|http://localhost:4006/api|salary sync for advances
TIMETABLE_API_URL|http://localhost:4014/api|teacher profiles
STUDENT_MANAGEMENT_API_URL|http://localhost:4024/api|student lookups
ACADEMIC_API_URL|http://localhost:4002/api|academic lookups
ATTENDANCE_API_URL|http://localhost:4008/api|attendance lookups
TEACHER_PORTAL_URL|http://localhost:4003/api|TichaPortal BFF
NOTIFICATION_SERVICE_URL|http://localhost:4001/api/v1/notifications|push/notify
EOF
    fi
    if [ "$MOD" = "TichaPortal" ] || [ "$MOD" = "TeacherPortal" ]; then
      if [ -f .env ]; then
        while IFS='|' read -r KEY VAL WHY; do
          [ -z "$KEY" ] && continue
          if grep -q "^${KEY}=" .env; then
            sed -i "s|^${KEY}=.*|${KEY}=${VAL}|" .env
          else
            echo "${KEY}=${VAL}" >> .env
            echo "  [backend] added ${KEY} (was missing â€” ${WHY})" | tee -a "$LOG"
          fi
        done <<'EOF'
IAM_API_URL|http://localhost:4001/api/v1|IAM users and academic settings
TIMETABLE_API_URL|http://localhost:4014/api|teacher timetable and lessons
ACADEMIC_API_URL|http://localhost:4002/api|assessments and marks
STUDENT_MANAGEMENT_API_URL|http://localhost:4024/api|classes and students
ATTENDANCE_API_URL|http://localhost:4008/api|teacher and class attendance
KAZI_API_URL|http://localhost:4018|Shule Avance / Ticha Deals
HR_API_URL|http://localhost:4007/api|staff directory for payroll page
PAYROLL_API_URL|http://localhost:4006/api|teacher payslip / salary
STUDENT_DISCIPLINE_API_URL|http://localhost:4019/api|discipline lookups
BABYEYI_API_URL|http://localhost:4017/api|legacy babyeyi resources
CURRICULUM_API_URL|http://localhost:3094/api|lesson plans and curriculum proxy
NOTIFICATION_SERVICE_URL|http://localhost:4001/api/v1/notifications|push/notify
EOF
      fi
    fi
    if [ "$MOD" = "StudentManagement" ] && [ -f .env ]; then
      while IFS='|' read -r KEY VAL WHY; do
        [ -z "$KEY" ] && continue
        if grep -q "^${KEY}=" .env; then
          sed -i "s|^${KEY}=.*|${KEY}=${VAL}|" .env
        else
          echo "${KEY}=${VAL}" >> .env
          echo "  [backend] added ${KEY} (was missing â€” ${WHY})" | tee -a "$LOG"
        fi
      done <<'EOF'
IAM_API_URL|http://localhost:4001/api/v1|Users & Access teaching staff for class teacher picker
IAM_PUBLIC_ORIGIN|https://shuleplus.rw|browser-loadable school logo on student list downloads
HR_API_URL|http://localhost:4007/api|HR teacher directory fallback
TIMETABLE_API_URL|http://localhost:4014/api|Timetable teacher profiles fallback
EOF
    fi
    if [ "$MOD" = "Timetable" ] && [ -f .env ]; then
      while IFS='|' read -r KEY VAL WHY; do
        [ -z "$KEY" ] && continue
        if grep -q "^${KEY}=" .env; then
          sed -i "s|^${KEY}=.*|${KEY}=${VAL}|" .env
        else
          echo "${KEY}=${VAL}" >> .env
          echo "  [backend] added ${KEY} (was missing â€” ${WHY})" | tee -a "$LOG"
        fi
      done <<'EOF'
IAM_API_URL|http://localhost:4001/api/v1|IAM academic settings
STUDENT_MANAGEMENT_API_URL|http://localhost:4024/api|classes and students from SM
ACADEMIC_API_URL|http://localhost:4024/api|alias â€” Timetable reads classes from SM
HR_API_URL|http://localhost:4007/api|HR staff for teacher assignments
EOF
    fi
    if [ "$MOD" = "Attendance" ] && [ -f .env ]; then
      while IFS='|' read -r KEY VAL WHY; do
        [ -z "$KEY" ] && continue
        if grep -q "^${KEY}=" .env; then
          sed -i "s|^${KEY}=.*|${KEY}=${VAL}|" .env
        else
          echo "${KEY}=${VAL}" >> .env
          echo "  [backend] added ${KEY} (was missing â€” ${WHY})" | tee -a "$LOG"
        fi
      done <<'EOF'
STUDENT_MANAGEMENT_API_URL|http://localhost:4024/api|Smart Access RFID lookup at gate devices
IAM_API_URL|http://localhost:4001/api/v1|org users and teaching staff roster
HR_API_URL|http://localhost:4007/api|HR staff directory and RFID cards
TIMETABLE_API_URL|http://localhost:4014/api|teacher schedules for staff attendance
NOTIFICATION_SERVICE_URL|http://localhost:4001/api/v1/notifications|parent SMS on entry/exit taps
PARENT_MIS_API_URL|http://localhost:4015/api|parent in-app attendance events
EOF
      # Sync SMS key to SERVICE/PLATFORM key â€” never leave literal "dev-service-key"
      SHARED_KEY=$(grep -E '^(SERVICE_API_KEY|PLATFORM_SERVICE_KEY)=' .env | head -1 | cut -d= -f2- || true)
      if [ -n "$SHARED_KEY" ] && [ "$SHARED_KEY" != "dev-service-key" ]; then
        if grep -q '^NOTIFICATION_SERVICE_API_KEY=' .env; then
          sed -i "s|^NOTIFICATION_SERVICE_API_KEY=.*|NOTIFICATION_SERVICE_API_KEY=${SHARED_KEY}|" .env
        else
          echo "NOTIFICATION_SERVICE_API_KEY=${SHARED_KEY}" >> .env
        fi
        echo "  [backend] NOTIFICATION_SERVICE_API_KEY synced to SERVICE/PLATFORM key" | tee -a "$LOG"
      fi
    fi
    if [ "$MOD" = "Authentication" ] && [ -f .env ]; then
      while IFS='|' read -r KEY VAL WHY; do
        [ -z "$KEY" ] && continue
        if grep -q "^${KEY}=" .env; then
          sed -i "s|^${KEY}=.*|${KEY}=${VAL}|" .env
        else
          echo "${KEY}=${VAL}" >> .env
          echo "  [backend] added ${KEY} (was missing â€” ${WHY})" | tee -a "$LOG"
        fi
      done <<'EOF'
ATTENDANCE_API_URL|http://localhost:4008/api|Super Admin gate device provisioning
STUDENT_MANAGEMENT_API_URL|http://localhost:4024/api|Smart Access student RFID lookup
INTERNAL_CHAT_API_URL|http://localhost:4029/api|ShuleChat SMS Center school quotas
CHAT_API_URL|http://localhost:4029/api|ShuleChat service alias
EOF
    fi
    if [ "$MOD" = "InternalChat" ] && [ -f .env ]; then
      while IFS='|' read -r KEY VAL WHY; do
        [ -z "$KEY" ] && continue
        if grep -q "^${KEY}=" .env; then
          sed -i "s|^${KEY}=.*|${KEY}=${VAL}|" .env
        else
          echo "${KEY}=${VAL}" >> .env
          echo "  [backend] added ${KEY} (was missing â€” ${WHY})" | tee -a "$LOG"
        fi
      done <<'EOF'
IAM_API_URL|http://localhost:4001/api/v1|org directory and JWT validation
STUDENT_MGMT_API_URL|http://localhost:4024/api|parent phone lists for SMS
NOTIFICATION_SERVICE_URL|http://localhost:4001/api/v1/notifications|SMS dispatch via IAM
EOF
      SHARED_KEY=$(grep -E '^(SERVICE_API_KEY|PLATFORM_SERVICE_KEY)=' .env | head -1 | cut -d= -f2- || true)
      if [ -n "$SHARED_KEY" ] && [ "$SHARED_KEY" != "dev-service-key" ]; then
        if grep -q '^NOTIFICATION_SERVICE_API_KEY=' .env; then
          sed -i "s|^NOTIFICATION_SERVICE_API_KEY=.*|NOTIFICATION_SERVICE_API_KEY=${SHARED_KEY}|" .env
        else
          echo "NOTIFICATION_SERVICE_API_KEY=${SHARED_KEY}" >> .env
        fi
        echo "  [backend] NOTIFICATION_SERVICE_API_KEY synced for ShuleChat SMS" | tee -a "$LOG"
      fi
    fi
    if [ "$MOD" = "ShuleTrip" ] && [ -f .env ]; then
      while IFS='|' read -r KEY VAL WHY; do
        [ -z "$KEY" ] && continue
        if grep -q "^${KEY}=" .env; then
          sed -i "s|^${KEY}=.*|${KEY}=${VAL}|" .env
        else
          echo "${KEY}=${VAL}" >> .env
          echo "  [backend] added ${KEY} (was missing â€” ${WHY})" | tee -a "$LOG"
        fi
      done <<'EOF'
IAM_API_URL|http://localhost:4001/api/v1|SSO and org provisioning
STUDENT_MANAGEMENT_API_URL|http://localhost:4024/api|learner manifest lookups
NOTIFICATION_SERVICE_URL|http://localhost:4001/api/v1/notifications|registration confirmation emails
PARENTMIS_API_URL|http://localhost:4015/api|publish approved trips to ParentMIS
EOF
      grep -q '^NODE_ENV=' .env && sed -i 's/^NODE_ENV=.*/NODE_ENV=production/' .env || echo 'NODE_ENV=production' >> .env
      grep -q '^MODULE_SLUG=' .env || echo 'MODULE_SLUG=shule-trip' >> .env
      # Registration emails must use the real notification service + shared service key
      SHARED_KEY=$(grep -E '^(SERVICE_API_KEY|PLATFORM_SERVICE_KEY)=' .env | head -1 | cut -d= -f2- || true)
      if [ -n "$SHARED_KEY" ] && [ "$SHARED_KEY" != "dev-service-key" ]; then
        if grep -q '^NOTIFICATION_SERVICE_API_KEY=' .env; then
          sed -i "s|^NOTIFICATION_SERVICE_API_KEY=.*|NOTIFICATION_SERVICE_API_KEY=${SHARED_KEY}|" .env
        else
          echo "NOTIFICATION_SERVICE_API_KEY=${SHARED_KEY}" >> .env
        fi
        echo "  [backend] NOTIFICATION_SERVICE_API_KEY synced for registration emails" | tee -a "$LOG"
      fi
      # Public links in emails / QR codes must use the UI host, never the API host
      if [ -n "$FEHOST" ]; then
        if grep -q '^SHULETRIP_PUBLIC_LOGIN_URL=' .env; then
          sed -i "s|^SHULETRIP_PUBLIC_LOGIN_URL=.*|SHULETRIP_PUBLIC_LOGIN_URL=https://${FEHOST}/login|" .env
        else
          echo "SHULETRIP_PUBLIC_LOGIN_URL=https://${FEHOST}/login" >> .env
        fi
      fi
      if grep -q '^UPLOAD_DIR=' .env; then
        sed -i 's|^UPLOAD_DIR=.*|UPLOAD_DIR=/var/lib/shuleplus/shule-trip/uploads|' .env
      else
        echo 'UPLOAD_DIR=/var/lib/shuleplus/shule-trip/uploads' >> .env
      fi
      mkdir -p /var/lib/shuleplus/shule-trip/uploads 2>/dev/null || true
    fi
    # MiniWebsite: server-side IAM/Babyeyi must use loopback (public shuleplus.rw:443 hairpin times out).
    if [ "$MOD" = "MiniWebsite" ] && [ -f .env ]; then
      while IFS='|' read -r KEY VAL WHY; do
        [ -z "$KEY" ] && continue
        if grep -q "^${KEY}=" .env; then
          sed -i "s|^${KEY}=.*|${KEY}=${VAL}|" .env
        else
          echo "${KEY}=${VAL}" >> .env
          echo "  [backend] added ${KEY} (was missing â€” ${WHY})" | tee -a "$LOG"
        fi
      done <<'EOF'
IAM_API_URL|http://localhost:4001/api/v1|regenerate/branding must reach auth-api on loopback
IAM_PUBLIC_ORIGIN|https://shuleplus.rw|browser loads school logos from apex /uploads
BABYEYI_API_URL|http://localhost:4017/api|public school circulars
EOF
      if ! grep -qE '[[:space:]]website-api\.shuleplus\.rw([[:space:]]|$)' /etc/hosts 2>/dev/null; then
        echo '127.0.0.1 website-api.shuleplus.rw' >> /etc/hosts
        echo "  [backend] added /etc/hosts hairpin for website-api.shuleplus.rw" | tee -a "$LOG"
      fi
    fi
    # Babyeyi QR verify links for parents (must be public subdomain)
    if [ "$MOD" = "BabyeyiWizard" ]; then
      if grep -q '^VERIFY_PUBLIC_URL=' .env; then
        sed -i 's|^VERIFY_PUBLIC_URL=.*|VERIFY_PUBLIC_URL=https://babyeyi.shuleplus.rw/verify|' .env
      else
        echo 'VERIFY_PUBLIC_URL=https://babyeyi.shuleplus.rw/verify' >> .env
      fi
      if grep -q '^IAM_ORIGIN=' .env; then
        sed -i 's|^IAM_ORIGIN=.*|IAM_ORIGIN=https://shuleplus.rw|' .env
      else
        echo 'IAM_ORIGIN=https://shuleplus.rw' >> .env
      fi
    fi
    if grep -q '^NODE_ENV=' .env; then
      sed -i 's|^NODE_ENV=.*|NODE_ENV=production|' .env
    else
      echo 'NODE_ENV=production' >> .env
    fi
  fi

  # Prisma generate + migrate when present (safe no-op if unused)
  if [ -f prisma/schema.prisma ]; then
    echo "  [backend] prisma generate..." | tee -a "$LOG"
    npx prisma generate >> "$LOG" 2>&1 || true
    echo "  [backend] prisma migrate deploy..." | tee -a "$LOG"
    npx prisma migrate deploy >> "$LOG" 2>&1 || true
    if [ "$MOD" = "KaziAvance" ] || [ "$MOD" = "AssetsPortal" ] || [ "$MOD" = "MiniWebsite" ] || [ "$MOD" = "Attendance" ] || [ "$MOD" = "Transport" ] || [ "$MOD" = "TichaPortal" ] || [ "$MOD" = "TeacherPortal" ]; then
      echo "  [backend] prisma db push ($MOD has no migration history)..." | tee -a "$LOG"
      npx prisma db push --skip-generate >> "$LOG" 2>&1 || true
    fi
    if [ "$MOD" = "BabyeyiWizard" ]; then
      echo "  [backend] prisma db push (Babyeyi schema drift fallback)..." | tee -a "$LOG"
      npx prisma db push --skip-generate >> "$LOG" 2>&1 || true
    fi
    if [ "$MOD" = "AssetsPortal" ] && [ -f "$REPO/scripts/patch-assets-portal-db.sh" ]; then
      echo "  [backend] SQL patch for Assets Portal columns..." | tee -a "$LOG"
      bash "$REPO/scripts/patch-assets-portal-db.sh" >> "$LOG" 2>&1 || true
    fi
  fi

  if [ "$MOD" = "InternalChat" ] && [ -f "$REPO/scripts/build-internal-chat-backend.sh" ]; then
    echo "  [backend] build-internal-chat-backend.sh (tsc needs devDependencies)..." | tee -a "$LOG"
    bash "$REPO/scripts/build-internal-chat-backend.sh" >> "$LOG" 2>&1
  elif grep -q '"build"' package.json 2>/dev/null && [ "$MOD" != "TichaPortal" ] && [ "$MOD" != "TeacherPortal" ]; then
    echo "  [backend] npm run build..." | tee -a "$LOG"
    npm run build >> "$LOG" 2>&1
  else
    echo "  [backend] skip npm run build (plain Node)" | tee -a "$LOG"
  fi

  # Prisma custom output (e.g. Academic) lands in src/generated â€” copy into dist for node
  if [ -d src/generated ]; then
    mkdir -p dist/generated
    cp -a src/generated/. dist/generated/ 2>/dev/null || true
    echo "  [backend] copied src/generated â†’ dist/generated" | tee -a "$LOG"
  fi

  ENTRY=""
  for f in dist/server.js dist/index.js dist/main.js dist/app.js; do
    [ -f "$f" ] && ENTRY="$f" && break
  done
  # TichaPortal BFF is plain Node (server.js) â€” never a stale dist/ from another module.
  if { [ "$MOD" = "TichaPortal" ] || [ "$MOD" = "TeacherPortal" ]; } && [ -f server.js ]; then
    ENTRY="server.js"
  fi

  if [ "$MOD" = "InternalChat" ] && [ -f "$REPO/scripts/fix-internal-chat-db.sh" ]; then
    echo "  [backend] ensure InternalChat DATABASE_URL (after env patch)..." | tee -a "$LOG"
    bash "$REPO/scripts/fix-internal-chat-db.sh" --prepare-only >> "$LOG" 2>&1 || {
      echo "  [backend] ERROR: fix-internal-chat-db failed â€” check DATABASE_URL / chat_module_db" | tee -a "$LOG"
      tail -n 40 "$LOG" | tee -a "$LOG" || true
      exit 1
    }
  fi

  pm2 delete "$PMBACK" >/dev/null 2>&1 || true
  if [ "$MOD" = "TichaPortal" ] || [ "$MOD" = "TeacherPortal" ]; then
    pm2 delete teachers-api teachers-web >/dev/null 2>&1 || true
  fi

  # Authentication bootstrap imports prisma/seed (TS source paths) â€” run via tsx
  if [ "$MOD" = "Authentication" ] && [ -f src/server.ts ]; then
    echo "  [backend] prisma generate (required for tsx src/server.ts)..." | tee -a "$LOG"
    npx prisma generate >> "$LOG" 2>&1 || {
      echo "  [backend] ERROR: prisma generate failed" | tee -a "$LOG"
      tail -n 40 "$LOG" | tee -a "$LOG" || true
      exit 1
    }
    echo "  [backend] pm2 start tsx src/server.ts â†’ $PMBACK (NODE_ENV=production)" | tee -a "$LOG"
    # Ensure Auth .env forces production catalog URLs (not localhost:3004)
    if [ -f .env ]; then
      if grep -q '^NODE_ENV=' .env; then
        sed -i 's|^NODE_ENV=.*|NODE_ENV=production|' .env
      else
        echo 'NODE_ENV=production' >> .env
      fi
      if grep -q '^FORCE_LOCAL_MODULE_URLS=' .env; then
        sed -i 's|^FORCE_LOCAL_MODULE_URLS=.*|FORCE_LOCAL_MODULE_URLS=false|' .env
      else
        echo 'FORCE_LOCAL_MODULE_URLS=false' >> .env
      fi
      if grep -q '^FRONTEND_URL=' .env; then
        sed -i 's|^FRONTEND_URL=.*|FRONTEND_URL=https://shuleplus.rw|' .env
      else
        echo 'FRONTEND_URL=https://shuleplus.rw' >> .env
      fi
    fi
    echo "  [backend] apply module subdomains to catalog..." | tee -a "$LOG"
    node "$REPO/scripts/apply-module-subdomains.mjs" >> "$LOG" 2>&1 || true
    pm2 start "npx tsx src/server.ts" --name "$PMBACK" --interpreter none \
      --update-env --env NODE_ENV=production >> "$LOG" 2>&1
    sleep 4
    ATT_CFG=$(grep '^ATTENDANCE_API_URL=' .env 2>/dev/null | head -1 | cut -d= -f2- || true)
    echo "  [backend] ATTENDANCE_API_URL=${ATT_CFG:-<missing>}" | tee -a "$LOG"
    if [ -n "$ATT_CFG" ]; then
      if curl -sf "${ATT_CFG%/}/health" >/dev/null 2>&1; then
        echo "  [backend] attendance upstream ok (${ATT_CFG%/}/health)" | tee -a "$LOG"
      else
        echo "  [backend] WARNING: attendance unreachable at ${ATT_CFG} â€” Gate Devices will return 503" | tee -a "$LOG"
        echo "  [backend] FIX: ensure attendance-api on :4008, then pm2 restart auth-api --update-env" | tee -a "$LOG"
      fi
    fi
  elif [ -n "$ENTRY" ]; then
    echo "  [backend] pm2 start $ENTRY â†’ $PMBACK" | tee -a "$LOG"
    pm2 start "$ENTRY" --name "$PMBACK" --cwd "$BDIR" --update-env --env NODE_ENV=production >> "$LOG" 2>&1
    if [ -n "$BPORT" ]; then
      if [ "$MOD" = "MiniWebsite" ]; then
        sleep 6
      elif [ "$MOD" = "ActionPlanMIS" ]; then
        sleep 5
      elif [ "$MOD" = "InternalChat" ]; then
        sleep 6
      else
        sleep 3
      fi
      HEALTH_PATH="/health"
      if [ -f .env ] && grep -qE '^API_PREFIX=/api' .env; then
        HEALTH_PATH="/api/health"
      fi
      HEALTH_OK=0
      HEALTH_ATTEMPTS=12
      [ "$MOD" = "InternalChat" ] && HEALTH_ATTEMPTS=20
      for attempt in $(seq 1 "$HEALTH_ATTEMPTS"); do
        if curl -sf "http://127.0.0.1:${BPORT}${HEALTH_PATH}" >/dev/null \
          || curl -sf "http://127.0.0.1:${BPORT}/api/health" >/dev/null \
          || curl -sf "http://127.0.0.1:${BPORT}/health" >/dev/null; then
          HEALTH_OK=1
          echo "  [backend] health ok on :${BPORT}${HEALTH_PATH} (attempt ${attempt})" | tee -a "$LOG"
          break
        fi
        sleep 2
      done
      if [ "$HEALTH_OK" -eq 0 ]; then
        echo "  [backend] HEALTH CHECK FAILED on :${BPORT} after 24s (tried /api/health and /health) â€” last logs:" | tee -a "$LOG"
        pm2 logs "$PMBACK" --lines 30 --nostream | tee -a "$LOG" || true
      fi
    fi
  elif [ -f server.js ]; then
    echo "  [backend] pm2 start server.js â†’ $PMBACK" | tee -a "$LOG"
    pm2 start server.js --name "$PMBACK" --cwd "$BDIR" --update-env --env NODE_ENV=production >> "$LOG" 2>&1
    if [ -n "$BPORT" ]; then
      sleep 3
      HEALTH_OK=0
      for attempt in $(seq 1 12); do
        if curl -sf "http://127.0.0.1:${BPORT}/api/health" >/dev/null \
          || curl -sf "http://127.0.0.1:${BPORT}/health" >/dev/null; then
          HEALTH_OK=1
          echo "  [backend] health ok on :${BPORT} (attempt ${attempt})" | tee -a "$LOG"
          break
        fi
        sleep 2
      done
      if [ "$HEALTH_OK" -eq 0 ]; then
        echo "  [backend] HEALTH CHECK FAILED on :${BPORT} â€” last logs:" | tee -a "$LOG"
        pm2 logs "$PMBACK" --lines 30 --nostream | tee -a "$LOG" || true
      fi
    fi
  else
    echo "  [backend] no dist entry â€” fallback tsx src/server.ts" | tee -a "$LOG"
    if [ -f src/server.ts ]; then
      pm2 start "npx tsx src/server.ts" --name "$PMBACK" --interpreter none \
        --update-env --env NODE_ENV=production >> "$LOG" 2>&1
    elif [ -f src/index.ts ]; then
      pm2 start "npx tsx src/index.ts" --name "$PMBACK" --interpreter none \
        --update-env --env NODE_ENV=production >> "$LOG" 2>&1
    else
      echo "  [backend] ERROR: no entry point found" | tee -a "$LOG"
    fi
  fi
else
  echo "  [backend] $BDIR not found â€” skipping" | tee -a "$LOG"
fi

# ---------------- Frontend ----------------
_skip_frontend() {
  case "${SKIP_FRONTEND:-}" in 1|true|yes) return 0 ;; esac
  return 1
}

if _skip_frontend && [ -d "$FDIR" ]; then
  echo "  [frontend] SKIP_FRONTEND â€” no build (nginx serves existing dist)" | tee -a "$LOG"
  if [ "$MOD" = "ShuleTrip" ]; then
    cd "$FDIR" || exit 1
    cat > .env.production <<EOF
VITE_API_URL=https://${APIHOST}/api
VITE_IAM_URL=https://shuleplus.rw
VITE_IAM_API_URL=https://shuleplus.rw/api/v1
VITE_PUBLIC_APP_URL=https://${FEHOST}
EOF
    echo "  [frontend] wrote .env.production (for PC vite build)" | tee -a "$LOG"
  fi
  if [ -f "$FDIR/dist/index.html" ]; then
    echo "  [frontend] dist ok: $FDIR/dist" | tee -a "$LOG"
  else
    echo "  [frontend] WARN: $FDIR/dist/index.html missing â€” upload dist or run full redeploy" | tee -a "$LOG"
  fi
elif [ -d "$FDIR" ]; then
  cd "$FDIR" || exit 1
  echo "  [frontend] npm install..." | tee -a "$LOG"
  # Next.js builds need devDependencies (@tailwindcss/postcss, typescript, etc.)
  # Vite builds need devDependencies (vite, plugins, typescript, etc.)
  if [ "$MOD" = "InternalChat" ] && [ -f "$REPO/scripts/build-shulechat-frontend.sh" ]; then
    echo "  [frontend] ShuleChat: build-shulechat-frontend.sh..." | tee -a "$LOG"
    bash "$REPO/scripts/build-shulechat-frontend.sh" >> "$LOG" 2>&1 || {
      echo "  [frontend] ERROR: ShuleChat frontend build failed" | tee -a "$LOG"
      tail -n 40 "$LOG" | tee -a "$LOG" || true
      exit 1
    }
    find node_modules/.bin -type f -exec chmod +x {} \; 2>/dev/null || true
  elif [ -f next.config.js ] || [ -f next.config.ts ] || [ -f next.config.mjs ] || [ -f vite.config.ts ] || [ -f vite.config.js ]; then
    npm install --include=dev >> "$LOG" 2>&1
  else
    npm install >> "$LOG" 2>&1
  fi
  find node_modules/.bin -type f -exec chmod +x {} \; 2>/dev/null || true

  if [ -f vite.config.ts ] || [ -f vite.config.js ]; then
    if [ "$MOD" = "InternalChat" ] && [ -f dist/index.html ]; then
      echo "  [frontend] ShuleChat dist ready â€” skip duplicate Vite build" | tee -a "$LOG"
      if [ -n "$PMFRONT" ]; then
        pm2 delete "$PMFRONT" >/dev/null 2>&1 || true
      fi
    else
    # Vite: remove local overrides that would poison production bundles
    rm -f .env.local .env.development.local
    cat > .env.production <<EOF
VITE_API_URL=https://${APIHOST}
VITE_TP_API_URL=https://${APIHOST}
VITE_IAM_URL=https://shuleplus.rw
VITE_IAM_API_URL=https://shuleplus.rw/api/v1
VITE_KAZI_API_URL=https://kazi-api.shuleplus.rw
EOF
    if [ "$MOD" = "InternalChat" ]; then
      cat > .env.production <<EOF
VITE_API_URL=https://${APIHOST}/api
VITE_SOCKET_URL=https://${FEHOST}
VITE_IAM_URL=https://shuleplus.rw
VITE_IAM_API_URL=https://shuleplus.rw/api/v1
EOF
    elif [ "$MOD" = "ShuleTrip" ]; then
      cat > .env.production <<EOF
VITE_API_URL=https://${APIHOST}/api
VITE_IAM_URL=https://shuleplus.rw
VITE_IAM_API_URL=https://shuleplus.rw/api/v1
VITE_PUBLIC_APP_URL=https://${FEHOST}
EOF
    elif [ "$MOD" = "Academic" ]; then
      cat > .env.production <<EOF
VITE_API_URL=https://${APIHOST}/api
VITE_IAM_URL=https://shuleplus.rw
VITE_IAM_API_URL=https://shuleplus.rw/api/v1
VITE_PARENT_PORTAL_URL=https://parents.shuleplus.rw
EOF
    elif [ "$MOD" != "TichaPortal" ] && [ "$MOD" != "TeacherPortal" ]; then
      cat > .env.production <<EOF
VITE_API_URL=https://${APIHOST}/api
VITE_IAM_URL=https://shuleplus.rw
VITE_IAM_API_URL=https://shuleplus.rw/api/v1
EOF
    fi
    echo "  [frontend] Vite build..." | tee -a "$LOG"
    VITE_BUILD_NODE_OPTS="--max-old-space-size=4096"
    if [ "$MOD" = "InternalChat" ]; then
      VITE_BUILD_NODE_OPTS="--max-old-space-size=6144"
    fi
    # Academic (and similar) may fail tsc -b on unused/MUI typings â€” still emit dist
    if NODE_OPTIONS="${NODE_OPTIONS:-} ${VITE_BUILD_NODE_OPTS}" npm run build >> "$LOG" 2>&1; then
      :
    else
      echo "  [frontend] npm run build failed â€” trying vite-only (may take 10â€“20 min on small VPS)" | tee -a "$LOG"
      NODE_OPTIONS="${NODE_OPTIONS:-} ${VITE_BUILD_NODE_OPTS}" npx vite build >> "$LOG" 2>&1 \
        || NODE_OPTIONS="${NODE_OPTIONS:-} ${VITE_BUILD_NODE_OPTS}" node ./node_modules/vite/bin/vite.js build >> "$LOG" 2>&1 || true
    fi
    # Drop any leftover PM2 web process â€” Nginx serves dist/
    if [ -n "$PMFRONT" ]; then
      pm2 delete "$PMFRONT" >/dev/null 2>&1 || true
    fi
    # Academic is static-only; a stale academic-web on :6116 breaks babyeyi.shuleplus.rw.
    if [ "$MOD" = "Academic" ]; then
      pm2 delete academic-web >/dev/null 2>&1 || true
      fuser -k 6116/tcp 2>/dev/null || true
      if [ -f "$REPO/scripts/generate-nginx-modules.sh" ]; then
        echo "  [frontend] regenerate nginx (Academic static + babyeyi proxy)" | tee -a "$LOG"
        sudo bash "$REPO/scripts/generate-nginx-modules.sh" >> "$LOG" 2>&1 || true
      fi
    fi
    if [ -f dist/index.html ]; then
      echo "  [frontend] static build â†’ $FDIR/dist" | tee -a "$LOG"
    else
      echo "  [frontend] ERROR: dist/index.html missing â€” build failed. Last 60 log lines:" | tee -a "$LOG"
      tail -n 60 "$LOG" | tee -a "$LOG" || true
      exit 1
    fi
    fi
  else
    # CRITICAL: Next.js loads .env.local OVER .env.production â€” leftover localhost
    # files on the server bake Access Denied (browser calls localhost APIs).
    rm -f .env.local .env.development.local
    # Auth IAM expects /api/v1; apex Nginx proxies /api/ â†’ auth-api
    if [ "$MOD" = "Authentication" ]; then
      cat > .env.production <<EOF
NEXT_PUBLIC_API_URL=https://shuleplus.rw/api/v1
NEXT_PUBLIC_TEACHER_PORTAL_URL=https://ticha.shuleplus.rw/login
NEXT_PUBLIC_PARENT_PORTAL_URL=https://parents.shuleplus.rw/login
NEXT_PUBLIC_SHULEKIT_URL=https://materials.shuleplus.rw
NEXT_PUBLIC_SHULEKIT_API_URL=https://materials-api.shuleplus.rw/api
NEXT_PUBLIC_ACADEMIC_API_URL=https://academic-api.shuleplus.rw/api
NEXT_PUBLIC_BABYEYI_API_URL=https://babyeyi-api.shuleplus.rw/api
NEXT_PUBLIC_MINI_WEBSITE_URL=https://website.shuleplus.rw
EOF
    elif [ "$MOD" = "ParentMIS" ]; then
      # Browser-facing public hosts. Backend still uses localhost:* in Backend/.env.
      # Use *-api hosts for APIs (nginx API_HOST), not the UI hosts.
      cat > .env.production <<EOF
NEXT_PUBLIC_API_URL=https://parents.shuleplus.rw/api
NEXT_PUBLIC_IAM_URL=https://shuleplus.rw
NEXT_PUBLIC_IAM_API_URL=https://shuleplus.rw/api/v1
NEXT_PUBLIC_STUDENT_MGMT_API_URL=https://studentmanagement-api.shuleplus.rw/api
NEXT_PUBLIC_FEES_PORTAL_URL=https://fees.shuleplus.rw
NEXT_PUBLIC_PARENT_PORTAL_URL=https://parents.shuleplus.rw
NEXT_PUBLIC_MODULE_NAME=Parent Portal
EOF
    elif [ "$MOD" = "KaziAvance" ]; then
      # Kazi FE reads NEXT_PUBLIC_KAZI_API_URL (paths already include /api)
      cat > .env.production <<EOF
NEXT_PUBLIC_KAZI_API_URL=https://${APIHOST}
NEXT_PUBLIC_API_URL=https://${APIHOST}
NEXT_PUBLIC_IAM_URL=https://shuleplus.rw
NEXT_PUBLIC_IAM_API_URL=https://shuleplus.rw/api/v1
EOF
    elif [ "$MOD" = "Library" ]; then
      cat > .env.production <<EOF
NEXT_PUBLIC_API_URL=https://${APIHOST}/api
NEXT_PUBLIC_IAM_URL=https://shuleplus.rw
NEXT_PUBLIC_IAM_API_URL=https://shuleplus.rw/api/v1
NEXT_PUBLIC_STUDENT_MGMT_API_URL=https://studentmanagement-api.shuleplus.rw/api
NEXT_PUBLIC_MODULE_NAME=Library
EOF
    elif [ "$MOD" = "PrintCardMIS" ]; then
      cat > .env.production <<EOF
NEXT_PUBLIC_API_URL=https://${APIHOST}/api
NEXT_PUBLIC_IAM_URL=https://shuleplus.rw
NEXT_PUBLIC_IAM_API_URL=https://shuleplus.rw/api/v1
NEXT_PUBLIC_PUBLIC_SITE_URL=https://shuleplus.rw
NEXT_PUBLIC_STUDENT_MANAGEMENT_API_URL=https://studentmanagement-api.shuleplus.rw/api
NEXT_PUBLIC_HR_API_URL=https://hr-api.shuleplus.rw/api
EOF
    elif [ "$MOD" = "Attendance" ]; then
      cat > .env.production <<EOF
NEXT_PUBLIC_API_URL=https://${APIHOST}/api
NEXT_PUBLIC_IAM_URL=https://shuleplus.rw
NEXT_PUBLIC_IAM_API_URL=https://shuleplus.rw/api/v1
NEXT_PUBLIC_STUDENT_MANAGEMENT_API_URL=https://studentmanagement-api.shuleplus.rw/api
NEXT_PUBLIC_HR_API_URL=https://hr-api.shuleplus.rw/api
NEXT_PUBLIC_MODULE_SLUG=attendance
EOF
    elif [ "$MOD" = "Transport" ]; then
      cat > .env.production <<EOF
NEXT_PUBLIC_API_URL=https://${APIHOST}/api
NEXT_PUBLIC_IAM_URL=https://shuleplus.rw
NEXT_PUBLIC_IAM_API_URL=https://shuleplus.rw/api/v1
NEXT_PUBLIC_MODULE_SLUG=transport
NEXT_PUBLIC_MAP_TILE_PRESET=osm
EOF
    else
      # Module APIs mount under /api; IAM is apex Auth
      cat > .env.production <<EOF
NEXT_PUBLIC_API_URL=https://${APIHOST}/api
NEXT_PUBLIC_IAM_URL=https://shuleplus.rw
NEXT_PUBLIC_IAM_API_URL=https://shuleplus.rw/api/v1
EOF
    fi
    # Highest Next priority â€” wins even if someone recreates .env.local
    cp -f .env.production .env.production.local
    if [ ! -f next.config.js ] && [ ! -f next.config.ts ] && [ ! -f next.config.mjs ]; then
      cat > next.config.js <<'EOF'
/** @type {import('next').NextConfig} */
module.exports = {
  typescript: { ignoreBuildErrors: true },
  eslint: { ignoreDuringBuilds: true },
};
EOF
    fi
    # Next.js static export (output: 'export') produces out/ and cannot run `next start`.
    IS_NEXT_EXPORT=false
    if [ "$MOD" = "ParentMIS" ] || grep -qE "output:[[:space:]]*['\"]export['\"]" next.config.js 2>/dev/null || grep -qE "output:[[:space:]]*['\"]export['\"]" next.config.mjs 2>/dev/null; then
      IS_NEXT_EXPORT=true
    fi

    if [ "$IS_NEXT_EXPORT" = true ]; then
      echo "  [frontend] Next.js static export build (out/)..." | tee -a "$LOG"
      export NEXT_IGNORE_INCORRECT_LOCKFILE=true
      export NODE_OPTIONS="${NODE_OPTIONS:-} --max-old-space-size=4096"
      unset NEXT_DIST_DIR
      # Never wipe the live export before the new one is verified: an interrupted
      # or OOM-killed build would otherwise leave the running `serve` process
      # with no out/, so every URL returns 404 "The requested path could not be found".
      rm -rf out.prev
      if [ -d out ]; then mv out out.prev; fi
      FRONT_BUILD_OK=false
      if NEXT_IGNORE_INCORRECT_LOCKFILE=true npx next build >> "$LOG" 2>&1; then
        FRONT_BUILD_OK=true
      else
        echo "  [frontend] next build failed â€” last 60 log lines:" | tee -a "$LOG"
        tail -n 60 "$LOG" | tee -a "$LOG" || true
      fi

      if [ "$FRONT_BUILD_OK" != true ] || [ ! -f out/index.html ]; then
        rm -rf out
        if [ -d out.prev ]; then
          mv out.prev out
          echo "  [frontend] build failed â€” restored previous out/ (site stays up)" | tee -a "$LOG"
        fi
        echo "  [frontend] ERROR: static export failed â€” out/index.html missing (see $LOG)" | tee -a "$LOG"
        exit 1
      fi
      rm -rf out.prev

      if [ -n "$PMFRONT" ] && [ -n "$FPORT" ]; then
        pm2 delete "$PMFRONT" >/dev/null 2>&1 || true
        echo "  [frontend] free port :${FPORT}..." | tee -a "$LOG"
        fuser -k "${FPORT}/tcp" 2>/dev/null || true
        sleep 2
        echo "  [frontend] pm2 serve out/ on :$FPORT â†’ $PMFRONT" | tee -a "$LOG"
        pm2 start npx --name "$PMFRONT" --cwd "$FDIR" --interpreter none \
          -- --yes serve@latest -s out -l "tcp://0.0.0.0:${FPORT}" >> "$LOG" 2>&1
        sleep 4
        if ! pm2 describe "$PMFRONT" 2>/dev/null | grep -qE 'status\s+â”‚\s+online'; then
          echo "  [frontend] ERROR: $PMFRONT failed to stay online. Last logs:" | tee -a "$LOG"
          pm2 logs "$PMFRONT" --lines 40 --nostream | tee -a "$LOG" || true
          exit 1
        fi
        # npx may need to download serve@latest on first run â€” retry instead of failing once.
        FRONT_OK=false
        for _ in $(seq 1 12); do
          if curl -sf "http://127.0.0.1:${FPORT}/" >/dev/null 2>&1 \
             || curl -sf "http://127.0.0.1:${FPORT}/login" >/dev/null 2>&1; then
            FRONT_OK=true
            break
          fi
          sleep 2
        done
        if [ "$FRONT_OK" = true ]; then
          echo "  [frontend] ok on :${FPORT} ($MOD static export)" | tee -a "$LOG"
        else
          echo "  [frontend] ERROR: :${FPORT} not responding â€” ${FEHOST:-frontend} will 502" | tee -a "$LOG"
          pm2 logs "$PMFRONT" --lines 30 --nostream | tee -a "$LOG" || true
          exit 1
        fi
      fi
    else
      # Build into a staging dir while auth-web keeps serving the previous .next (avoids unstyled apex during build).
      STAGING=".next-staging-$$"
      echo "  [frontend] Next.js build â†’ $STAGING (live .next kept until swap)..." | tee -a "$LOG"
      rm -rf "$STAGING"
      export NEXT_IGNORE_INCORRECT_LOCKFILE=true
      export NEXT_DIST_DIR="$STAGING"
      FRONT_BUILD_OK=false
      if NEXT_IGNORE_INCORRECT_LOCKFILE=true NEXT_DIST_DIR="$STAGING" npx next build >> "$LOG" 2>&1; then
        FRONT_BUILD_OK=true
      else
        echo "  [frontend] next build failed â€” last 60 log lines:" | tee -a "$LOG"
        tail -n 60 "$LOG" | tee -a "$LOG" || true
        rm -rf "$STAGING"
      fi

      if [ -n "$PMFRONT" ] && [ -n "$FPORT" ]; then
        if [ "$FRONT_BUILD_OK" = true ] && [ -f "$STAGING/BUILD_ID" ]; then
          pm2 stop "$PMFRONT" >/dev/null 2>&1 || true
          rm -rf .next
          mv "$STAGING" .next
          # Prevent stale NEXT_DIST_DIR from leaking into pm2 restart/start.
          unset NEXT_DIST_DIR
          export NEXT_DIST_DIR=.next
          find "$FDIR" -maxdepth 1 -type d -name '.next-staging-*' -exec rm -rf {} + 2>/dev/null || true
        else
          unset NEXT_DIST_DIR || true
          rm -rf "$STAGING" 2>/dev/null || true
        fi
        # If build failed but previous .next exists, keep serving previous build instead of causing 502.
        if [ "$FRONT_BUILD_OK" != true ] || [ ! -f .next/BUILD_ID ]; then
          if [ -f .next/BUILD_ID ]; then
            echo "  [frontend] WARNING: new build unavailable; keeping/restarting previous .next to avoid 502" | tee -a "$LOG"
          else
            echo "  [frontend] ERROR: no usable .next build for $PMFRONT (see $LOG)" | tee -a "$LOG"
            pm2 delete "$PMFRONT" >/dev/null 2>&1 || true
            exit 1
          fi
        fi

        if [ "$MOD" = "Authentication" ] || [ "$MOD" = "BabyeyiWizard" ] || [ "$MOD" = "ParentMIS" ]; then
          if [ "$MOD" = "BabyeyiWizard" ]; then
            pm2 delete academic-web >/dev/null 2>&1 || true
          fi
          echo "  [frontend] free port :${FPORT} (avoid stale next on :${FPORT} while pm2 is errored)..." | tee -a "$LOG"
          fuser -k "${FPORT}/tcp" 2>/dev/null || true
          sleep 2
        fi
        if [ "$MOD" = "Authentication" ]; then
          echo "  [frontend] restart auth-web (kill stale :${FPORT}, nginx apex, verify CSS)..." | tee -a "$LOG"
          bash "$REPO/scripts/restart-auth-web.sh" >> "$LOG" 2>&1 || {
            echo "  [frontend] ERROR: restart-auth-web failed - see $LOG" | tee -a "$LOG"
            exit 1
          }
        else
          pm2 delete "$PMFRONT" >/dev/null 2>&1 || true
          if [ ! -f .next/BUILD_ID ]; then
            echo "  [frontend] ERROR: next build failed - not starting $PMFRONT (see $LOG)" | tee -a "$LOG"
            exit 1
          fi
          echo "  [frontend] pm2 start next start -H 0.0.0.0 -p $FPORT -> $PMFRONT" | tee -a "$LOG"
          pm2 start "npx next start -H 0.0.0.0 -p $FPORT" --name "$PMFRONT" --interpreter none \
            --cwd "$FDIR" --update-env \
            --env NEXT_IGNORE_INCORRECT_LOCKFILE=true --env HOSTNAME=0.0.0.0 >> "$LOG" 2>&1
          online=0
          for i in $(seq 1 12); do
            if pm2 describe "$PMFRONT" 2>/dev/null | grep -qE 'status\s+[│|]\s+online'; then
              code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 5 "http://127.0.0.1:${FPORT}/" 2>/dev/null || echo 000)
              if [ "$code" != "000" ] && [ "$code" != "502" ] && [ "$code" != "503" ]; then
                online=1
                break
              fi
            fi
            sleep 3
          done
          if [ "$online" -ne 1 ]; then
            echo "  [frontend] ERROR: $PMFRONT failed to become ready (port conflict or bad .next). Last errors:" | tee -a "$LOG"
            pm2 logs "$PMFRONT" --err --lines 35 --nostream | tee -a "$LOG" || true
            exit 1
          fi
        fi
          if [ "$MOD" = "BabyeyiWizard" ]; then
            sleep 3
            BW_HTML=$(curl -sf "http://127.0.0.1:${FPORT}/" 2>/dev/null || true)
            if echo "$BW_HTML" | grep -qi 'Academic Dashboard\|>Academic<\|Subjects.*Examinations'; then
              echo "  [frontend] ERROR: :${FPORT} is serving Academic â€” wrong app on Babyeyi port" | tee -a "$LOG"
              pm2 describe "$PMFRONT" | tee -a "$LOG" || true
              exit 1
            fi
            if echo "$BW_HTML" | grep -qi 'Babyeyi Wizard\|Create, manage and publish\|Missing access token\|Verifying license'; then
              echo "  [frontend] ok on :${FPORT} (BabyeyiWizard)" | tee -a "$LOG"
            else
              echo "  [frontend] WARNING: :${FPORT} content unexpected â€” verify manually" | tee -a "$LOG"
            fi
          fi
          if [ "$MOD" = "ParentMIS" ]; then
            sleep 3
            if curl -sf "http://127.0.0.1:${FPORT}/login" >/dev/null 2>&1; then
              echo "  [frontend] ok on :${FPORT}/login (ParentMIS)" | tee -a "$LOG"
            else
              echo "  [frontend] ERROR: :${FPORT}/login not responding â€” parents.shuleplus.rw will 502" | tee -a "$LOG"
              pm2 logs "$PMFRONT" --err --lines 25 --nostream | tee -a "$LOG" || true
              exit 1
            fi
          fi
          if [ "$MOD" = "Transport" ]; then
            sleep 3
            TR_HTML=$(curl -sf "http://127.0.0.1:${FPORT}/dashboard" 2>/dev/null || true)
            if echo "$TR_HTML" | grep -qi 'Academic Dashboard\|>Academic<\|Subjects.*Examinations'; then
              echo "  [frontend] ERROR: :${FPORT} is serving Academic â€” wrong app on Transport port" | tee -a "$LOG"
              exit 1
            fi
            if [ -f "$REPO/scripts/generate-nginx-modules.sh" ]; then
              echo "  [frontend] regenerate nginx (transport.shuleplus.rw â†’ :${FPORT})..." | tee -a "$LOG"
              sudo bash "$REPO/scripts/generate-nginx-modules.sh" >> "$LOG" 2>&1 || true
            fi
          fi
        fi
      fi
    fi
else
  echo "  [frontend] $FDIR not found â€” skipping" | tee -a "$LOG"
fi

echo "===== DONE $MOD =====" | tee -a "$LOG"
