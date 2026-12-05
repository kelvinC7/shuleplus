server {
    server_name staging.travooz.com;
    root /var/www/staging.travooz.com;
    index index.html;

    # staging must never show up in search engines
    add_header X-Robots-Tag "noindex, nofollow" always;

    # the site is a single page: every address opens index.html
    location / {
        try_files $uri /index.html;
    }

    # built files have new names on every build, so they can be cached for long
    location /assets/ {
        expires 30d;
        add_header Cache-Control "public, immutable";
        try_files $uri =404;
    }

    listen 443 ssl; # managed by Certbot
    ssl_certificate /etc/letsencrypt/live/staging.travooz.com/fullchain.pem; # managed by Certbot
    ssl_certificate_key /etc/letsencrypt/live/staging.travooz.com/privkey.pem; # managed by Certbot
    include /etc/letsencrypt/options-ssl-nginx.conf; # managed by Certbot
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem; # managed by Certbot

}
server {
    if ($host = staging.travooz.com) {
        return 301 https://$host$request_uri;
    } # managed by Certbot


    listen 80;
    server_name staging.travooz.com;
    return 404; # managed by Certbot


}