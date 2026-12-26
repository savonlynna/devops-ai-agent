# svlynna CI Triage: container used by the GitHub Action and for running anywhere.
# Runs as root on purpose: GitHub mounts the job summary and output files root-owned.
FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY bin ./bin
COPY src ./src
ENTRYPOINT ["node", "/app/bin/ci-triage.mjs"]
