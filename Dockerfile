FROM node:24-alpine
WORKDIR /app
COPY --chown=node:node package.json ./
COPY --chown=node:node server/ server/
COPY --chown=node:node public/ public/
RUN mkdir -p /app/.data && chown node:node /app/.data && chmod 700 /app/.data
USER node
ENV HOST=0.0.0.0 PORT=3056 DATA_DIR=/app/.data NODE_ENV=production
EXPOSE 3056
HEALTHCHECK --interval=30s --timeout=4s --start-period=5s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "server/index.mjs"]
