FROM mcr.microsoft.com/playwright:v1.50.0-noble

WORKDIR /work/tests/playwright
COPY package.json ./
RUN npm install --no-audit --no-fund

WORKDIR /work
