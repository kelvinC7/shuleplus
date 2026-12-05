# Staging partner and admin portal: https://vendor-staging.travooz.com  ->  the built files of /frontend
# Put in /etc/nginx/sites-available/vendor-staging.travooz.com, link into sites-enabled, then: certbot --nginx -d vendor-staging.travooz.com
server {
    server_name vendor-staging.travooz.com;
    root /var/www/vendor-staging.travooz.com;
    index index.html;

    add_header X-Robots-Tag "noindex, nofollow" always;

    location / {
        try_files $uri /index.html;   # a single-page app: every address opens index.html
    }
    location /assets/ {
        expires 30d;
        add_header Cache-Control "public, immutable";
        try_files $uri =404;
    }

    listen 443 ssl; # managed by Certbot
    ssl_certificate /etc/letsencrypt/live/vendor-staging.travooz.com/fullchain.pem; # managed by Certbot
    ssl_certificate_key /etc/letsencrypt/live/vendor-staging.travooz.com/privkey.pem; # managed by Certbot
    include /etc/letsencrypt/options-ssl-nginx.conf; # managed by Certbot
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem; # managed by Certbot

}

server {
    if ($host = vendor-staging.travooz.com) {
        return 301 https://$host$request_uri;
    } # managed by Certbot


    listen 80;
    server_name vendor-staging.travooz.com;
    return 404; # managed by Certbot


}