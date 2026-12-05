server {
    server_name young.ntucikwe.com;

    location / {
        proxy_pass http://localhost:5008;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;

  proxy_set_header Command $http_command;
        proxy_set_header Content-Type $content_type;
    }

    listen 443 ssl; # managed by Certbot
    ssl_certificate /etc/letsencrypt/live/young.ntucikwe.com/fullchain.pem; # managed by Certbot
    ssl_certificate_key /etc/letsencrypt/live/young.ntucikwe.com/privkey.pem; # managed by Certbot
    include /etc/letsencrypt/options-ssl-nginx.conf; # managed by Certbot
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem; # managed by Certbot

}
server {
    if ($host = young.ntucikwe.com) {
        return 301 https://$host$request_uri;
    } # managed by Certbot


    listen 80;
    server_name young.ntucikwe.com;
    return 404; # managed by Certbot


}
