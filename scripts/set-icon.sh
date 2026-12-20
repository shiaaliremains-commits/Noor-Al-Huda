#!/data/data/com.termux/files/usr/bin/bash
set -e

G='\033[0;32m'
Y='\033[1;33m'
C='\033[0;36m'
R='\033[0;31m'
D='\033[2m'
N='\033[0m'

if [ ! -d "$HOME/storage/shared" ]; then
  printf "\n  ${Y}Requesting storage access... Tap Allow on screen.${N}\n"
  termux-setup-storage
  sleep 2
fi

printf "\n  ${Y}Select Your App Logo Image${N}\n"
printf "  ${D}──────────────────────────────────────────${N}\n"

mapfile -t FILES < <(
  find "$HOME/storage/shared/Download" "$HOME/storage/shared/Pictures" "$HOME/storage/shared/DCIM" \
    -maxdepth 3 -type f \( -iname '*.png' -o -iname '*.jpg' -o -iname '*.jpeg' -o -iname '*.webp' \) \
    -printf '%T@ %p\n' 2>/dev/null | sort -rn | head -n 8 | cut -d' ' -f2-
)

if [ "${#FILES[@]}" -eq 0 ]; then
  printf "  ${C}Paste full path to your PNG image:${N} "
  read -r CHOSEN
else
  for i in "${!FILES[@]}"; do
    num=$((i + 1))
    name=$(basename "${FILES[$i]}")
    folder=$(basename "$(dirname "${FILES[$i]}")")
    printf "  ${C}[%d]${N} %s ${D}(%s)${N}\n" "$num" "$name" "$folder"
  done
  printf "\n  ${G}[Enter]${N} Use [1] (newest image)  ${D}or type number 1-%d / full path${N}\n" "${#FILES[@]}"
  printf "  ${C}Choice › ${N}"
  read -r PICK
  if [ -z "$PICK" ]; then
    CHOSEN="${FILES[0]}"
  elif [[ "$PICK" =~ ^[0-9]+$ ]] && [ "$PICK" -ge 1 ] && [ "$PICK" -le "${#FILES[@]}" ]; then
    CHOSEN="${FILES[$((PICK - 1))]}"
  else
    CHOSEN="$PICK"
  fi
fi

if [ -z "$CHOSEN" ] || [ ! -f "$CHOSEN" ]; then
  printf "\n  ${R}✗ Image file not found.${N}\n\n"
  exit 1
fi

mkdir -p resources www/img
cp "$CHOSEN" resources/icon.png
cp "$CHOSEN" www/img/app-logo.png
printf "\n  ${G}✓ Logo installed from:${N} %s\n" "$(basename "$CHOSEN")"
printf "  ${D}Saved to resources/icon.png and www/img/app-logo.png${N}\n\n"
