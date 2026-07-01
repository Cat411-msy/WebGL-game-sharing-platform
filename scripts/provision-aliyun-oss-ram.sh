#!/usr/bin/env bash
set -euo pipefail

ACCOUNT_ID="1712965333647798"
ROLE_NAME="game-review-webgl-upload-role"
ROLE_POLICY_NAME="GameReviewWebglUploadPolicy"
BACKEND_POLICY_NAME="GameReviewBackendOssPolicy"
BACKEND_USER="game-review-backend"

ROLE_POLICY_B64="eyJWZXJzaW9uIjoiMSIsIlN0YXRlbWVudCI6W3siRWZmZWN0IjoiQWxsb3ciLCJBY3Rpb24iOlsib3NzOlB1dE9iamVjdCIsIm9zczpJbml0aWF0ZU11bHRpcGFydFVwbG9hZCIsIm9zczpVcGxvYWRQYXJ0Iiwib3NzOkNvbXBsZXRlTXVsdGlwYXJ0VXBsb2FkIiwib3NzOkFib3J0TXVsdGlwYXJ0VXBsb2FkIl0sIlJlc291cmNlIjpbImFjczpvc3M6KjoqOmdhbWUtcmV2aWV3LXdlYmdsLTIwMjYwNjE5L2dhbWUtemlwcy8qIl19XX0="
BACKEND_POLICY_B64="eyJWZXJzaW9uIjoiMSIsIlN0YXRlbWVudCI6W3siRWZmZWN0IjoiQWxsb3ciLCJBY3Rpb24iOlsib3NzOkdldE9iamVjdCJdLCJSZXNvdXJjZSI6WyJhY3M6b3NzOio6KjpnYW1lLXJldmlldy13ZWJnbC0yMDI2MDYxOS9nYW1lLXppcHMvKiJdfSx7IkVmZmVjdCI6IkFsbG93IiwiQWN0aW9uIjpbIm9zczpEZWxldGVPYmplY3QiXSwiUmVzb3VyY2UiOlsiYWNzOm9zczoqOio6Z2FtZS1yZXZpZXctd2ViZ2wtMjAyNjA2MTkvZ2FtZS16aXBzL3Byb2Jlcy8qIl19LHsiRWZmZWN0IjoiQWxsbG93IiwiQWN0aW9uIjpbIm9zczpQdXRPYmplY3QiXSwiUmVzb3VyY2UiOlsiYWNzOm9zczoqOio6Z2FtZS1yZXZpZXctd2ViZ2wtMjAyNjA2MTkvd2ViZ2wtZ2FtZXMvKiJdfSx7IkVmZmVjdCI6IkFsbG93IiwiQWN0aW9uIjpbInN0czpBc3N1bWVSb2xlIl0sIlJlc291cmNlIjpbImFjczpyYW06OjE3MTI5NjUzMzM2NDc3OTg6cm9sZS9nYW1lLXJldmlldy13ZWJnbC11cGxvYWQtcm9sZSJdfV19"
PUBLIC_KEY_B64="MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAmNRQWziYVqXQ5YHBmz4uLwgxVsNR8jwKAcG35BafKrRfMOzWpSRvz/9Z4IZDGURdFdOZTT2plAdKNBM1sRo17wIV32gK9758TBodLA9x4egiLwQ9mohf2xxRMMDgtGKtWp6xBEuxAp0abew0sUk4skSrcuiK6F5MSSUDffbrs5b/asVFZncq9J+S44ASxoO8jX6+skRMzeKtEGVnoIes8Q1MDIZNjC7vEXz5qHqPhRRd4bSrb7CPSs8lEHbXnwM70neFNt7XsF30ZBymJgVmXavOIQb1UFbv4oETrDeiQCVPIayF3U2PinKHxVqvkvqgRv5PWH6788vVSfnrDLbnawIDAQAB"

for command in aliyun jq openssl; do
  command -v "$command" >/dev/null || { echo "Missing command: $command" >&2; exit 1; }
done

ROLE_POLICY=$(printf '%s' "$ROLE_POLICY_B64" | base64 -d)
BACKEND_POLICY=$(printf '%s' "$BACKEND_POLICY_B64" | base64 -d)

aliyun ram GetRole --RoleName "$ROLE_NAME" >/dev/null

if ! aliyun ram GetPolicy --PolicyType Custom --PolicyName "$ROLE_POLICY_NAME" >/dev/null 2>&1; then
  aliyun ram CreatePolicy --PolicyName "$ROLE_POLICY_NAME" --PolicyDocument "$ROLE_POLICY" --Description "Browser multipart upload to game-zips only" >/dev/null
fi

if ! aliyun ram ListPoliciesForRole --RoleName "$ROLE_NAME" | jq -e --arg name "$ROLE_POLICY_NAME" '.Policies.Policy[]? | select(.PolicyName == $name)' >/dev/null; then
  aliyun ram AttachPolicyToRole --PolicyType Custom --PolicyName "$ROLE_POLICY_NAME" --RoleName "$ROLE_NAME" >/dev/null
fi

if ! aliyun ram GetPolicy --PolicyType Custom --PolicyName "$BACKEND_POLICY_NAME" >/dev/null 2>&1; then
  aliyun ram CreatePolicy --PolicyName "$BACKEND_POLICY_NAME" --PolicyDocument "$BACKEND_POLICY" --Description "Game review backend OSS processing and STS assume role" >/dev/null
fi

if ! aliyun ram GetUser --UserName "$BACKEND_USER" >/dev/null 2>&1; then
  aliyun ram CreateUser --UserName "$BACKEND_USER" --DisplayName "Game Review Backend" >/dev/null
fi

if ! aliyun ram ListPoliciesForUser --UserName "$BACKEND_USER" | jq -e --arg name "$BACKEND_POLICY_NAME" '.Policies.Policy[]? | select(.PolicyName == $name)' >/dev/null; then
  aliyun ram AttachPolicyToUser --PolicyType Custom --PolicyName "$BACKEND_POLICY_NAME" --UserName "$BACKEND_USER" >/dev/null
fi

ACCESS_KEYS=$(aliyun ram ListAccessKeys --UserName "$BACKEND_USER")
ACCESS_KEY_COUNT=$(printf '%s' "$ACCESS_KEYS" | jq '[.AccessKeys.AccessKey[]?] | length')
if [ "$ACCESS_KEY_COUNT" -ne 0 ]; then
  if [ "${ROTATE_EXISTING_ACCESS_KEY:-0}" = "1" ] && [ "$ACCESS_KEY_COUNT" -eq 1 ]; then
    OLD_ACCESS_KEY_ID=$(printf '%s' "$ACCESS_KEYS" | jq -r '.AccessKeys.AccessKey[0].AccessKeyId')
    aliyun ram DeleteAccessKey --UserName "$BACKEND_USER" --UserAccessKeyId "$OLD_ACCESS_KEY_ID" >/dev/null
    unset OLD_ACCESS_KEY_ID
  else
    echo "ACCESS_KEY_ALREADY_EXISTS: expected zero keys, or exactly one key with ROTATE_EXISTING_ACCESS_KEY=1." >&2
    exit 42
  fi
fi

ACCESS_KEY_JSON=$(aliyun ram CreateAccessKey --UserName "$BACKEND_USER")
ACCESS_KEY_ID=$(printf '%s' "$ACCESS_KEY_JSON" | jq -r '.AccessKey.AccessKeyId // .AccessKeyId')
ACCESS_KEY_SECRET=$(printf '%s' "$ACCESS_KEY_JSON" | jq -r '.AccessKey.AccessKeySecret // .AccessKeySecret')
if [ -z "$ACCESS_KEY_ID" ] || [ "$ACCESS_KEY_ID" = "null" ] || [ -z "$ACCESS_KEY_SECRET" ] || [ "$ACCESS_KEY_SECRET" = "null" ]; then
  echo "AccessKey response was missing the expected fields." >&2
  exit 1
fi

printf '%s' "$PUBLIC_KEY_B64" | base64 -d > /tmp/game-review-public.der
openssl pkey -pubin -inform DER -in /tmp/game-review-public.der -out /tmp/game-review-public.pem >/dev/null 2>&1
SECRET_JSON=$(jq -cn --arg id "$ACCESS_KEY_ID" --arg secret "$ACCESS_KEY_SECRET" '{id:$id,secret:$secret}')
ENCRYPTED=$(printf '%s' "$SECRET_JSON" | openssl pkeyutl -encrypt -pubin -inkey /tmp/game-review-public.pem -pkeyopt rsa_padding_mode:oaep | base64 -w0)
rm -f /tmp/game-review-public.der /tmp/game-review-public.pem
unset ACCESS_KEY_JSON ACCESS_KEY_ID ACCESS_KEY_SECRET SECRET_JSON

echo "RAM_PROVISION_OK"
echo "ROLE_ARN=acs:ram::${ACCOUNT_ID}:role/${ROLE_NAME}"
echo "GAME_REVIEW_SECRET=${ENCRYPTED}"
