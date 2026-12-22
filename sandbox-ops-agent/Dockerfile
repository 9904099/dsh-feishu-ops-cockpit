FROM node:24-alpine

# Create unprivileged sandbox user
RUN addgroup -S opsagent && adduser -S opsagent -G opsagent \
    && apk add --no-cache iproute2 procps curl

WORKDIR /app
COPY package.json server.mjs ./
COPY src ./src

RUN chown -R opsagent:opsagent /app
USER opsagent

ENV SANDBOX_BIND_HOST=0.0.0.0
ENV SANDBOX_PORT=18790
ENV SANDBOX_ID=container-sandbox-01

EXPOSE 18790
HEALTHCHECK --interval=15s --timeout=3s --retries=3 \
  CMD wget -qO- http://127.0.0.1:18790/healthz || exit 1

CMD ["node", "server.mjs"]
