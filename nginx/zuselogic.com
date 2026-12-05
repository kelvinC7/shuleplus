server {

    server_name zuselogic.com www.zuselogic.com;

    root /root/Projects/zuseqr/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    listen [::]:443 ssl; # managed by Certbot
    listen 443 ssl; # managed by Certbot
    ssl_certificate /etc/letsencrypt/live/zuselogic.com/fullchain.pem; # managed by Certbot
    ssl_certificate_key /etc/letsencrypt/live/zuselogic.com/privkey.pem; # managed by Certbot
    include /etc/letsencrypt/options-ssl-nginx.conf; # managed by Certbot
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem; # managed by Certbot

}
server {
    if ($host = zuselogic.com) {
        return 301 https://$host$request_uri;
    } # managed by Certbot


    listen 80;
    listen [::]:80;

    server_name zuselogic.com www.zuselogic.com;
    return 404; # managed by Certbot


}