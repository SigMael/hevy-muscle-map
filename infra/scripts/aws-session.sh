#!/usr/bin/env bash
# Sourced by the other scripts: always Paris, where the app runs (CloudShell would otherwise use the console's
# region), and the SSO profile only when no other credentials are at hand (GitHub Actions and CloudShell give some).
export MSYS_NO_PATHCONV=1
export AWS_REGION=eu-west-3
if [ -z "${AWS_ACCESS_KEY_ID:-}" ] && [ -z "${AWS_CONTAINER_CREDENTIALS_FULL_URI:-}" ]; then
    export AWS_PROFILE="${AWS_PROFILE:-jardin}"
fi
