server {
    server_name management.mopasltd.com;

    root /var/www/mtms-frontend;
    index index.html;

    # Never cache the page that points to the JS/CSS files
    location = /index.html {
        add_header Cache-Control "no-store, must-revalidate";
    }

    # Built files have a hash in their name, so they can be cached for a long time
    location /assets/ {
        add_header Cache-Control "public, max-age=31536000, immutable";
        try_files $uri =404;
    }

    location / {
        try_files $uri /index.html;
    }

    listen 443 ssl; # managed by Certbot
    ssl_certificate /etc/letsencrypt/live/management.mopasltd.com/fullchain.pem; # managed by Certbot
    ssl_certificate_key /etc/letsencrypt/live/management.mopasltd.com/privkey.pem; # managed by Certbot
    include /etc/letsencrypt/options-ssl-nginx.conf; # managed by Certbot
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem; # managed by Certbot

}
server {
    if ($host = management.mopasltd.com) {
        return 301 https://$host$request_uri;
    } # managed by Certbot


    listen 80;
    server_name management.mopasltd.com;
    return 404; # managed by Certbot


}
