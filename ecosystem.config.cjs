module.exports = {
  apps: [
    {
      name: "editory",
      script: "node_modules/next/dist/bin/next",
      args: "start -H 0.0.0.0",
      instances: 1,
      autorestart: true,
      max_memory_restart: "700M",
      max_restarts: 10,
      restart_delay: 5000,
      out_file: "./logs/editory-out.log",
      error_file: "./logs/editory-error.log",
      merge_logs: true,
      env: {
        NODE_ENV: "production",
        PORT: process.env.PORT || "3000",
      },
    },
  ],
};
