server {

    server_name antonyacademy.zuselogic.com;

    root /var/www/antonyacademy.zuselogic.com;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /assets/ {
        try_files $uri =404;
    }

    listen [::]:443 ssl; # managed by Certbot
    listen 443 ssl; # managed by Certbot
    ssl_certificate /etc/letsencrypt/live/antonyacademy.zuselogic.com/fullchain.pem; # managed by Certbot
    ssl_certificate_key /etc/letsencrypt/live/antonyacademy.zuselogic.com/privkey.pem; # managed by Certbot
    include /etc/letsencrypt/options-ssl-nginx.conf; # managed by Certbot
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem; # managed by Certbot

}
server {
    if ($host = antonyacademy.zuselogic.com) {
        return 301 https://$host$request_uri;
    } # managed by Certbot


    listen 80;
    listen [::]:80;

    server_name antonyacademy.zuselogic.com;
    return 404; # managed by Certbot


}