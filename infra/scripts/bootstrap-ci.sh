#!/usr/bin/env bash
# Run once by the owner, from the repository root (Git Bash on Windows works):
# deploys HevyMuscleMapCi (the role GitHub Actions deploys with) and puts the API's settings in SSM.
# Safe to run again: existing parameters are kept unless --replace-hevy-credentials is given.
set -euo pipefail
source "$(dirname "$0")/aws-session.sh"

readonly CDK="npx --yes aws-cdk@2.1149.0"
readonly PREFIX=/hevy-muscle-map
root="$(cd "$(dirname "$0")/../.." && pwd)"
replace_credentials=false
[ "${1:-}" = "--replace-hevy-credentials" ] && replace_credentials=true

step() { printf '\n== %s\n' "$1"; }
exists() { aws ssm get-parameter --name "$1" > /dev/null 2>&1; }

step "Compte AWS (profil ${AWS_PROFILE:-aucun, clés fournies})"
if ! account=$(aws sts get-caller-identity --query Account --output text 2>/dev/null); then
    echo "Pas de session AWS pour le profil ${AWS_PROFILE:-jardin}. Lance d'abord : aws sso login --profile ${AWS_PROFILE:-jardin} (ou aws login selon le profil)." >&2
    exit 1
fi
read -r -p "Déployer dans le compte $account ($AWS_REGION) ? [o/N] " answer
if [ "$answer" != "o" ] && [ "$answer" != "O" ]; then
    echo "Arrêté : connecte-toi au bon compte puis relance." >&2
    exit 1
fi

step "Fournisseur OIDC GitHub (un seul par compte, partagé avec MyGarden et MyDog)"
provider=$(aws iam list-open-id-connect-providers --output text --query \
    "OpenIDConnectProviderList[?ends_with(Arn, 'token.actions.githubusercontent.com')].Arn")
owned_here=$(aws cloudformation describe-stack-resources --stack-name HevyMuscleMapCi --output text --query \
    "StackResources[?ResourceType=='Custom::AWSCDKOpenIdConnectProvider'].PhysicalResourceId" 2>/dev/null || true)
if [ -n "$owned_here" ]; then
    echo "Créé par HevyMuscleMapCi, qui le garde : $owned_here"
    provider=""
elif [ -n "$provider" ]; then
    echo "Déjà présent, réutilisé : $provider"
else
    echo "Absent, HevyMuscleMapCi le crée."
fi

step "Synthèse de la stack CI (Gradle)"
if [ -n "${AWS_CONTAINER_CREDENTIALS_FULL_URI:-}" ]; then
    # CloudShell has 2 GB of memory and 1 GB in $HOME: one JVM at a time with a small heap, and the downloads
    # (Gradle, JDK, libraries, CDK) in /tmp, which is not limited.
    export GRADLE_OPTS="-Dorg.gradle.daemon=false"
    export JAVA_TOOL_OPTIONS="-Xmx384m"
    export GRADLE_USER_HOME=/tmp/gradle-home
    export npm_config_cache=/tmp/npm-cache
    echo "CloudShell : mémoire $(free -m | awk '/Mem:/ {print $7}') Mo libre, disque $(df -h "$HOME" | awk 'NR==2 {print $4}') libre."
fi
cd "$root/infra"
CDK_CONTEXT_JSON=$(node -e '
    const context = require("./cdk.json").context ?? {};
    if (process.argv[1]) context.githubOidcProviderArn = process.argv[1];
    console.log(JSON.stringify(context));' "$provider") CDK_OUTDIR=cdk.out ./gradlew -q run
cd "$root"

step "Bootstrap CDK (sans effet s'il est déjà fait)"
(cd "$root/infra" && $CDK bootstrap --app cdk.out "aws://$account/$AWS_REGION")

step "Déploiement de HevyMuscleMapCi"
(cd "$root/infra" && $CDK deploy --app cdk.out HevyMuscleMapCi --require-approval never)

step "Identifiants de l'app OAuth Hevy (developers.hevy.com)"
if exists "$PREFIX/hevy-client-secret" && [ "$replace_credentials" = false ]; then
    echo "Déjà dans SSM, gardés (relance avec --replace-hevy-credentials pour les changer)."
else
    read -r -p "Client ID : " client_id
    read -r -s -p "Client secret (rien ne s'affiche) : " client_secret
    echo
    aws ssm put-parameter --name "$PREFIX/hevy-client-id" --type String --value "$client_id" --overwrite > /dev/null
    aws ssm put-parameter --name "$PREFIX/hevy-client-secret" --type SecureString --value "$client_secret" --overwrite > /dev/null
    echo "Enregistrés : $PREFIX/hevy-client-id et $PREFIX/hevy-client-secret (chiffré)."
fi

step "Clés générées une fois (cookies de session, en-tête de CloudFront)"
if exists "$PREFIX/cookie-key"; then
    echo "Clé des cookies déjà dans SSM, gardée (la changer déconnecterait tout le monde)."
else
    aws ssm put-parameter --name "$PREFIX/cookie-key" --type SecureString --value "$(openssl rand -hex 64)" > /dev/null
    echo "Créée : $PREFIX/cookie-key (chiffrée)."
fi
if exists "$PREFIX/origin-verify"; then
    echo "Secret de CloudFront déjà dans SSM, gardé."
else
    aws ssm put-parameter --name "$PREFIX/origin-verify" --type String --value "$(openssl rand -hex 32)" > /dev/null
    echo "Créé : $PREFIX/origin-verify."
fi

step "À mettre dans GitHub (Settings > Secrets and variables > Actions)"
role_arn=$(aws cloudformation describe-stacks --stack-name HevyMuscleMapCi \
    --query "Stacks[0].Outputs[?OutputKey=='DeployRoleArn'].OutputValue" --output text)
echo "AWS_DEPLOY_ROLE_ARN = $role_arn"
echo "OWNER_EMAIL         = ton adresse e-mail (alertes du budget)"
echo
echo "Ensuite : un push sur main (ou « Run workflow » sur Deploy) déploie l'app."
