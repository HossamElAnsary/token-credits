# The image of the hosted demo. Four steps, in the shape of the framework's
# own Docker template, with pnpm in place of npm.

FROM node:24-alpine AS base
WORKDIR /app
# pnpm comes through Corepack, in the version package.json names.
RUN corepack enable

# 1. Every package, to build with.
FROM base AS all-packages
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

# 2. Only the packages the running server needs.
FROM base AS run-packages
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --prod

# 3. The build.
FROM all-packages AS build
COPY . .
RUN pnpm build

# 4. What runs: the build and its packages. No pnpm, no source.
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json ./
COPY --from=run-packages /app/node_modules ./node_modules
COPY --from=build /app/build ./build
EXPOSE 3000
# The server is started directly, not through a package manager, so the
# host's stop signal reaches it and it closes its connections first.
CMD ["node", "node_modules/@react-router/serve/bin.js", "./build/server/index.js"]
