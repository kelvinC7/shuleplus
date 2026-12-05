server {
    listen 80;
    listen [::]:80;

    server_name beadshsn.com www.beadshsn.com;

    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    listen [::]:443 ssl;

    server_name beadshsn.com www.beadshsn.com;

    ssl_certificate /etc/letsencrypt/live/beadshsn.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/beadshsn.com/privkey.pem;

    include /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;

    client_max_body_size 5M;

    root /root/Projects/beads_management/frontend/dist;
    index index.html;

    location = /assets {
        try_files /index.html =404;
    }

    location = /assets/ {
        try_files /index.html =404;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
