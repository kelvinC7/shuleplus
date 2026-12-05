
# HTTP: Redirect both domains to their respective HTTPS addresses
server {
    listen 80;
    listen [::]:80;

    server_name
        live.travooz.rw
        www.live.travooz.rw
        live.travooz.com
        www.live.travooz.com;

    location ^~ /.well-known/acme-challenge/ {
        root /var/www/live.travooz.rw;
        default_type text/plain;
        try_files $uri =404;
    }

    location / {
        return 301 https://$host$request_uri;
    }
}


# HTTPS: Travooz Rwanda
server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;

    server_name live.travooz.rw www.live.travooz.rw;

    ssl_certificate /etc/letsencrypt/live/live.travooz.rw/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/live.travooz.rw/privkey.pem;

    include /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;

    access_log /var/log/nginx/live.travooz.rw.access.log;
    error_log /var/log/nginx/live.travooz.rw.error.log;

    if ($host = www.live.travooz.rw) {
        return 301 https://live.travooz.rw$request_uri;
    }

    client_max_body_size 25M;

    location ^~ /api/ {
        proxy_pass http://127.0.0.1:7707/api/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_buffering off;
        proxy_read_timeout 60s;
        proxy_send_timeout 60s;
    }

    location ^~ /mist-admin/ {
        proxy_pass http://127.0.0.1:4242/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_buffering off;
        proxy_read_timeout 86400s;
        proxy_connect_timeout 120s;
    }

    location ^~ /mist-api/ {
        proxy_pass http://127.0.0.1:4242/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_buffering off;
        proxy_read_timeout 86400s;
    }

    location /vod/travooz/latest.ts {
        alias /var/www/live.travooz.rw/vod/travooz/latest.ts;
        add_header Content-Type video/mp2t;
        add_header Access-Control-Allow-Origin * always;
        add_header Cache-Control "no-cache, must-revalidate";
        try_files $uri =404;
    }

    location /vod/travooz1/latest.ts {
        alias /var/www/live.travooz.rw/vod/travooz1/latest.ts;
        add_header Content-Type video/mp2t;
        add_header Access-Control-Allow-Origin * always;
        add_header Cache-Control "no-cache, must-revalidate";
        try_files $uri =404;
    }

    location /vod {
        alias /var/www/live.travooz.rw/vod;
        autoindex off;
        add_header Access-Control-Allow-Origin * always;
        add_header Cache-Control "no-cache, must-revalidate";
    }

    root /var/www/live.travooz.com/client/dist;
    index index.html;

    location ~ \.html$ {
        try_files $uri =404;
        add_header Cache-Control "no-cache";
    }

    location ~* \.(css|js|jpg|jpeg|png|gif|ico|svg|webp|woff|woff2|ttf|eot|mp4|webm|map)$ {
        expires 30d;
        add_header Cache-Control "public, immutable";
        access_log off;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }

    location ^~ /uploads/ {
        proxy_pass http://127.0.0.1:7707;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}


# HTTPS: Travooz International (.com)
server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;

    server_name live.travooz.com www.live.travooz.com;

    ssl_certificate /etc/letsencrypt/live/live.travooz.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/live.travooz.com/privkey.pem;

    include /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;

    access_log /var/log/nginx/live.travooz.com.access.log;
    error_log /var/log/nginx/live.travooz.com.error.log;

    if ($host = www.live.travooz.com) {
        return 301 https://live.travooz.com$request_uri;
    }

    client_max_body_size 25M;

    location ^~ /api/ {
        proxy_pass http://127.0.0.1:7707/api/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_buffering off;
        proxy_read_timeout 60s;
        proxy_send_timeout 60s;
    }

    location ^~ /mist-admin/ {
        proxy_pass http://127.0.0.1:4242/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_buffering off;
        proxy_read_timeout 86400s;
        proxy_connect_timeout 120s;
    }

    location ^~ /mist-api/ {
        proxy_pass http://127.0.0.1:4242/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_buffering off;
        proxy_read_timeout 86400s;
    }

    location /vod/travooz/latest.ts {
        alias /var/www/live.travooz.rw/vod/travooz/latest.ts;
        add_header Content-Type video/mp2t;
        add_header Access-Control-Allow-Origin * always;
        add_header Cache-Control "no-cache, must-revalidate";
        try_files $uri =404;
    }

    location /vod/travooz1/latest.ts {
        alias /var/www/live.travooz.rw/vod/travooz1/latest.ts;
        add_header Content-Type video/mp2t;
        add_header Access-Control-Allow-Origin * always;
        add_header Cache-Control "no-cache, must-revalidate";
        try_files $uri =404;
    }

    location /vod {
        alias /var/www/live.travooz.rw/vod;
        autoindex off;
        add_header Access-Control-Allow-Origin * always;
        add_header Cache-Control "no-cache, must-revalidate";
    }

    root /var/www/live.travooz.com/client/dist;
    index index.html;

    location ~ \.html$ {
        try_files $uri =404;
        add_header Cache-Control "no-cache";
    }

    location ~* \.(css|js|jpg|jpeg|png|gif|ico|svg|webp|woff|woff2|ttf|eot|mp4|webm|map)$ {
        expires 30d;
        add_header Cache-Control "public, immutable";
        access_log off;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }

    location ^~ /uploads/ {
        proxy_pass http://127.0.0.1:7707;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}

