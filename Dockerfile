FROM node:26.1.0-alpine3.22

WORKDIR /app
COPY package.json index.js ./
COPY src/ src/

# ENTRYPOINT ["node", "--experimental-sqlite", "index.js"]
ENTRYPOINT ["node", "index.js"]
