#!/usr/bin/env bash
# Sourced by the other scripts: the region of the app, and the SSO profile when no credentials are given (GitHub Actions gives some).
export MSYS_NO_PATHCONV=1
export AWS_REGION="${AWS_REGION:-eu-west-3}"
if [ -z "${AWS_ACCESS_KEY_ID:-}" ]; then
    export AWS_PROFILE="${AWS_PROFILE:-jardin}"
fi
