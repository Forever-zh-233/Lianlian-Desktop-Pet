set -eu

: "${PET_BRIDGE_FILE:?Set PET_BRIDGE_FILE to the pet-bridge index.js path first}"

sed -i "s/host: '127.0.0.1'/host: '0.0.0.0'/" "$PET_BRIDGE_FILE"
grep 'host:' "$PET_BRIDGE_FILE"
echo 'Done'
