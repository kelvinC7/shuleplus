server {
    listen 80;
    listen [::]:80;

    server_name bms.zuselogic.com www.bms.zuselogic.com;

    root /root/Projects/beads_management/frontend/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }
}
