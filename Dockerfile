FROM node:20-alpine

WORKDIR /usr/src/app

COPY package*.json ./

RUN npm ci

COPY . .

# Generate dummy data once building the container
# RUN npm run seed

EXPOSE 8080

# Bridge the container network. Compose publishes the port on host loopback.
ENV MOCK_BIND_HOST=0.0.0.0

CMD ["npm", "start"]
