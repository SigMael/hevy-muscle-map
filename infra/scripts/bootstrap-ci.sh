#!/usr/bin/env bash
# Run once by the owner, from the repository root, with the AWS CLI alone (AWS CloudShell works, from a phone too):
# deploys the role GitHub Actions deploys with (infra/ci-role.yaml) and puts the API's settings in SSM.
# Safe to run again: existing parameters are kept unless --replace-hevy-credentials is given.
set -euo pipefail
source "$(dirname "$0")/aws-session.sh"

readonly PREFIX=/hevy-muscle-map
readonly STACK=HevyMuscleMapCi
readonly GITHUB_ISSUER=token.actions.githubusercontent.com
root="$(cd "$(dirname "$0")/../.." && pwd)"
replace_credentials=false
[ "${1:-}" = "--replace-hevy-credentials" ] && replace_credentials=true

step() { printf '\n== %s\n' "$1"; }
exists() { aws ssm get-parameter --name "$1" > /dev/null 2>&1; }

step "Compte AWS (profil ${AWS_PROFILE:-aucun, identifiants fournis})"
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
provider="arn:aws:iam::$account:oidc-provider/$GITHUB_ISSUER"
if aws iam get-open-id-connect-provider --open-id-connect-provider-arn "$provider" > /dev/null 2>&1; then
    echo "Déjà présent, réutilisé."
else
    aws iam create-open-id-connect-provider --url "https://$GITHUB_ISSUER" --client-id-list sts.amazonaws.com > /dev/null
    echo "Créé : $provider"
fi

step "Bootstrap CDK de $AWS_REGION (fait une fois par compte et région)"
if aws ssm get-parameter --name /cdk-bootstrap/hnb659fds/version > /dev/null 2>&1; then
    echo "Déjà fait (par MyGarden ou MyDog)."
else
    npx --yes aws-cdk@2.1149.0 bootstrap "aws://$account/$AWS_REGION"
fi

step "Rôle de déploiement de GitHub Actions (stack $STACK)"
aws cloudformation deploy --stack-name "$STACK" --template-file "$root/infra/ci-role.yaml" \
    --capabilities CAPABILITY_NAMED_IAM --no-fail-on-empty-changeset --tags app=hevy-muscle-map

step "Identifiants de l'app OAuth Hevy (developers.hevy.com)"
if exists "$PREFIX/hevy-client-secret" && [ "$replace_credentials" = false ]; then
    echo "Déjà dans SSM, gardés (relance avec --replace-hevy-credentials pour les changer)."
else
    # A paste from a phone can bring a stray space or line break, or lose the last character: strip, then show it back.
    # The client ID is not secret (it travels in every login link), so it is printed in full for checking.
    read -r -p "Client ID : " client_id
    client_id="${client_id//[[:space:]]/}"
    read -r -s -p "Client secret (rien ne s'affiche) : " client_secret
    client_secret="${client_secret//[[:space:]]/}"
    echo
    echo "Client ID lu    : $client_id (${#client_id} caractères)"
    echo "Client secret lu : ${#client_secret} caractères"
    read -r -p "C'est bien ce qu'affiche Bitwarden ? [o/N] " answer
    if [ "$answer" != "o" ] && [ "$answer" != "O" ]; then
        echo "Rien n'est enregistré : relance avec --replace-hevy-credentials." >&2
        exit 1
    fi
    aws ssm put-parameter --name "$PREFIX/hevy-client-id" --type String --value "$client_id" --overwrite > /dev/null
    aws ssm put-parameter --name "$PREFIX/hevy-client-secret" --type SecureString --value "$client_secret" --overwrite > /dev/null
    echo "Enregistrés : $PREFIX/hevy-client-id et $PREFIX/hevy-client-secret (chiffré)."
    # The API reads SSM when it starts: changing its configuration replaces the running copies.
    if aws lambda get-function --function-name hevy-muscle-map-api > /dev/null 2>&1; then
        aws lambda update-function-configuration --function-name hevy-muscle-map-api \
            --description "Identifiants Hevy rechargés le $(date +%F) à $(date +%T)" > /dev/null
        echo "API redémarrée : elle lit les nouveaux identifiants."
    fi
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
role_arn=$(aws cloudformation describe-stacks --stack-name "$STACK" \
    --query "Stacks[0].Outputs[?OutputKey=='DeployRoleArn'].OutputValue" --output text)
echo "AWS_DEPLOY_ROLE_ARN = $role_arn"
echo "OWNER_EMAIL         = ton adresse e-mail (alertes du budget)"
echo
echo "Ensuite : « Run workflow » sur Deploy (ou un push sur main) déploie l'app."
