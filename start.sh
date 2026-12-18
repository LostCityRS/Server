#!/bin/sh

cd "$(dirname "$0")" || exit 1

if ! git --version >/dev/null 2>&1; then
	echo "Git is necessary. Install it from https://git-scm.com, then run this again."
	exit 1
fi

if ! npm --version >/dev/null 2>&1; then
	echo "Node.js 24 or newer is necessary. Install it from https://nodejs.org, then run this again."
	exit 1
fi

if ! node -e "process.exit(parseInt(process.versions.node) >= 24 ? 0 : 1)"; then
	echo "Your Node.js is too old ($(node --version)). Install version 24 or newer from https://nodejs.org, then run this again."
	exit 1
fi

if ! npm install --no-audit --no-fund --loglevel=error; then
	echo "The launcher could not be installed. Check your internet connection, then run this again."
	exit 1
fi

exec node start.js
